import { describe, it, expect, afterAll } from 'vitest';
import { request, app, prisma, cleanupTestData, createCompanyWithAdmin, createClient, createUserAs, PASSWORD } from './helpers.js';

// Testes de integração: precisam do PostgreSQL com as migrations aplicadas.
afterAll(async () => {
  await cleanupTestData();
  await prisma.$disconnect();
});

const auth = (token) => ({ Authorization: `Bearer ${token}` });

let counter = 0;
async function addProfessional(token, data = {}) {
  counter += 1;
  return request(app)
    .post('/professionals')
    .set(auth(token))
    .send({ name: `Profissional ${counter}`, email: `pro${counter}-${Date.now()}@example.com`, password: PASSWORD, ...data });
}

describe('cadastro de profissionais (administrador)', () => {
  it('cria profissional com conta de acesso, sem expor senha', async () => {
    const ctx = await createCompanyWithAdmin();
    const res = await addProfessional(ctx.accessToken, { name: 'Dra. Paula', email: 'paula@example.com', specialty: 'Fisioterapia' });
    expect(res.status).toBe(201);
    expect(res.body.professional.name).toBe('Dra. Paula');
    expect(res.body.professional.specialty).toBe('Fisioterapia');
    expect(JSON.stringify(res.body)).not.toMatch(/password|hash/i);

    const login = await request(app).post('/auth/login').send({ companySlug: ctx.slug, email: 'paula@example.com', password: PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.user.role).toBe('PROFESSIONAL');
  });

  it('rejeita e-mail duplicado (409) e dados inválidos (400)', async () => {
    const ctx = await createCompanyWithAdmin();
    expect((await addProfessional(ctx.accessToken, { email: 'repetido@example.com' })).status).toBe(201);
    expect((await addProfessional(ctx.accessToken, { email: 'repetido@example.com' })).status).toBe(409);
    expect((await addProfessional(ctx.accessToken, { password: '123' })).status).toBe(400);
    expect((await addProfessional(ctx.accessToken, { role: 'ADMIN' })).status).toBe(400);
  });

  it('edita nome e especialidade, e registra auditoria', async () => {
    const ctx = await createCompanyWithAdmin();
    const { body } = await addProfessional(ctx.accessToken, { specialty: 'Massagem' });
    const id = body.professional.id;

    const res = await request(app).patch(`/professionals/${id}`).set(auth(ctx.accessToken)).send({ name: 'Novo Nome', specialty: null });
    expect(res.status).toBe(200);
    expect(res.body.professional.name).toBe('Novo Nome');
    expect(res.body.professional.specialty).toBeNull();

    const log = await prisma.auditLog.findFirst({ where: { companyId: ctx.company.id, action: 'PROFESSIONAL_UPDATED', entityId: id } });
    expect(log).not.toBeNull();
  });

  it('desativar bloqueia o login e some da lista pública; reativar volta', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    const { body } = await addProfessional(ctx.accessToken, { name: 'Profissional Saindo', email: 'saindo@example.com' });
    const id = body.professional.id;

    const before = await request(app).get('/professionals').set(auth(client.accessToken));
    expect(before.body.data.map((p) => p.id)).toContain(id);

    await request(app).patch(`/professionals/${id}`).set(auth(ctx.accessToken)).send({ active: false });
    expect((await request(app).post('/auth/login').send({ companySlug: ctx.slug, email: 'saindo@example.com', password: PASSWORD })).status).toBe(401);

    const after = await request(app).get('/professionals').set(auth(client.accessToken));
    expect(after.body.data.map((p) => p.id)).not.toContain(id);
    expect((await request(app).get(`/professionals/${id}`).set(auth(client.accessToken))).status).toBe(404);

    // O administrador continua enxergando o inativo.
    const adminView = await request(app).get('/professionals?active=false').set(auth(ctx.accessToken));
    expect(adminView.body.data.map((p) => p.id)).toContain(id);

    await request(app).patch(`/professionals/${id}`).set(auth(ctx.accessToken)).send({ active: true });
    expect((await request(app).post('/auth/login').send({ companySlug: ctx.slug, email: 'saindo@example.com', password: PASSWORD })).status).toBe(200);
  });
});

describe('visibilidade por perfil', () => {
  it('cliente vê só dados públicos; administrador vê o e-mail', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    await addProfessional(ctx.accessToken, { name: 'Dr. Carlos', email: 'carlos@example.com', specialty: 'Ortopedia' });

    const asClient = await request(app).get('/professionals').set(auth(client.accessToken));
    expect(asClient.status).toBe(200);
    expect(asClient.body.data[0]).toEqual({ id: expect.any(String), name: 'Dr. Carlos', specialty: 'Ortopedia' });
    expect(JSON.stringify(asClient.body)).not.toContain('carlos@example.com');

    const asAdmin = await request(app).get('/professionals').set(auth(ctx.accessToken));
    expect(asAdmin.body.data[0].email).toBe('carlos@example.com');
  });

  it('cliente não consegue buscar por e-mail de profissional', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    await addProfessional(ctx.accessToken, { name: 'Dr. Carlos', email: 'carlos@example.com' });
    const res = await request(app).get('/professionals?search=carlos@example').set(auth(client.accessToken));
    expect(res.body.total).toBe(0);
  });

  it('CLIENT e PROFESSIONAL não criam nem editam profissionais (403)', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    const pro = await createUserAs(ctx.accessToken, ctx.slug, 'PROFESSIONAL');
    const proRow = await prisma.professional.findUnique({ where: { userId: pro.user.id } });

    expect((await addProfessional(client.accessToken)).status).toBe(403);
    expect((await addProfessional(pro.accessToken)).status).toBe(403);
    expect((await request(app).patch(`/professionals/${proRow.id}`).set(auth(pro.accessToken)).send({ specialty: 'Auto-promoção' })).status).toBe(403);
    expect((await request(app).get('/professionals')).status).toBe(401);
  });

  it('profissional consulta o próprio cadastro em /professionals/me', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    await addProfessional(ctx.accessToken, { name: 'Dra. Eu', email: 'eu@example.com', specialty: 'Nutrição' });
    const login = await request(app).post('/auth/login').send({ companySlug: ctx.slug, email: 'eu@example.com', password: PASSWORD });

    const me = await request(app).get('/professionals/me').set(auth(login.body.accessToken));
    expect(me.status).toBe(200);
    expect(me.body.professional.email).toBe('eu@example.com');
    expect((await request(app).get('/professionals/me').set(auth(client.accessToken))).status).toBe(403);
  });
});

describe('busca, filtros, paginação e isolamento', () => {
  it('pagina e busca por nome ou especialidade', async () => {
    const ctx = await createCompanyWithAdmin();
    await addProfessional(ctx.accessToken, { name: 'Ana Pilates', specialty: 'Pilates' });
    await addProfessional(ctx.accessToken, { name: 'Bruno Yoga', specialty: 'Yoga' });
    await addProfessional(ctx.accessToken, { name: 'Carla Pilates', specialty: 'Pilates' });

    const page1 = await request(app).get('/professionals?page=1&pageSize=2').set(auth(ctx.accessToken));
    expect(page1.body.total).toBe(3);
    expect(page1.body.data).toHaveLength(2);
    expect((await request(app).get('/professionals?page=2&pageSize=2').set(auth(ctx.accessToken))).body.data).toHaveLength(1);

    const bySpecialty = await request(app).get('/professionals?search=pilates').set(auth(ctx.accessToken));
    expect(bySpecialty.body.total).toBe(2);
    const byName = await request(app).get('/professionals?search=bruno').set(auth(ctx.accessToken));
    expect(byName.body.data.map((p) => p.name)).toEqual(['Bruno Yoga']);
  });

  it('empresa A não enxerga nem altera profissional da empresa B', async () => {
    const a = await createCompanyWithAdmin();
    const b = await createCompanyWithAdmin();
    const created = await addProfessional(b.accessToken, { name: 'Profissional da B' });
    const id = created.body.professional.id;

    expect((await request(app).get(`/professionals/${id}`).set(auth(a.accessToken))).status).toBe(404);
    expect((await request(app).patch(`/professionals/${id}`).set(auth(a.accessToken)).send({ active: false })).status).toBe(404);
    expect((await request(app).get('/professionals').set(auth(a.accessToken))).body.total).toBe(0);
    expect((await prisma.professional.findUnique({ where: { id } })).active).toBe(true);
  });
});

describe('troca de perfil em /users mantém os cadastros coerentes', () => {
  it('virar PROFESSIONAL cria o cadastro; deixar de ser desativa', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);

    await request(app).patch(`/users/${client.user.id}`).set(auth(ctx.accessToken)).send({ role: 'PROFESSIONAL' });
    const asPro = await prisma.professional.findUnique({ where: { userId: client.user.id } });
    expect(asPro.active).toBe(true);
    expect((await prisma.client.findUnique({ where: { userId: client.user.id } })).active).toBe(false);

    await request(app).patch(`/users/${client.user.id}`).set(auth(ctx.accessToken)).send({ role: 'CLIENT' });
    expect((await prisma.professional.findUnique({ where: { userId: client.user.id } })).active).toBe(false);
    expect((await prisma.client.findUnique({ where: { userId: client.user.id } })).active).toBe(true);
  });
});

describe('desativar usuário também desativa o cadastro dele', () => {
  it('profissional desativado deixa de ficar ativo (e volta ao reativar); cliente idem', async () => {
    const ctx = await createCompanyWithAdmin();
    const pro = await createUserAs(ctx.accessToken, ctx.slug, 'PROFESSIONAL');
    const cli = await createUserAs(ctx.accessToken, ctx.slug, 'CLIENT');

    await request(app).patch(`/users/${pro.user.id}`).set(auth(ctx.accessToken)).send({ active: false });
    await request(app).patch(`/users/${cli.user.id}`).set(auth(ctx.accessToken)).send({ active: false });
    expect((await prisma.professional.findUnique({ where: { userId: pro.user.id } })).active).toBe(false);
    expect((await prisma.client.findUnique({ where: { userId: cli.user.id } })).active).toBe(false);

    await request(app).patch(`/users/${pro.user.id}`).set(auth(ctx.accessToken)).send({ active: true });
    expect((await prisma.professional.findUnique({ where: { userId: pro.user.id } })).active).toBe(true);
  });
});
