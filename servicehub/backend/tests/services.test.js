import { describe, it, expect, afterAll } from 'vitest';
import { request, app, prisma, cleanupTestData, createCompanyWithAdmin, createClient, PASSWORD } from './helpers.js';

// Testes de integração: precisam do PostgreSQL com as migrations aplicadas.
afterAll(async () => {
  await cleanupTestData();
  await prisma.$disconnect();
});

const auth = (token) => ({ Authorization: `Bearer ${token}` });

const addCategory = (token, name) => request(app).post('/service-categories').set(auth(token)).send({ name });
const addService = (token, data = {}) =>
  request(app)
    .post('/services')
    .set(auth(token))
    .send({ name: 'Corte de cabelo', price: 50, durationMinutes: 30, ...data });

let counter = 0;
async function addProfessional(token, data = {}) {
  counter += 1;
  return request(app)
    .post('/professionals')
    .set(auth(token))
    .send({ name: `Profissional ${counter}`, email: `svc-pro${counter}-${Date.now()}@example.com`, password: PASSWORD, ...data });
}

describe('categorias', () => {
  it('administrador cria e edita; nome repetido (sem diferenciar maiúsculas) dá 409', async () => {
    const ctx = await createCompanyWithAdmin();
    const created = await addCategory(ctx.accessToken, 'Cabelo');
    expect(created.status).toBe(201);
    expect((await addCategory(ctx.accessToken, 'cabelo')).status).toBe(409);

    const other = await addCategory(ctx.accessToken, 'Barba');
    const clash = await request(app).patch(`/service-categories/${other.body.category.id}`).set(auth(ctx.accessToken)).send({ name: 'CABELO' });
    expect(clash.status).toBe(409);

    const edit = await request(app).patch(`/service-categories/${other.body.category.id}`).set(auth(ctx.accessToken)).send({ name: 'Barba e bigode' });
    expect(edit.status).toBe(200);
    expect(edit.body.category.name).toBe('Barba e bigode');
  });

  it('mesmo nome é permitido em empresas diferentes', async () => {
    const a = await createCompanyWithAdmin();
    const b = await createCompanyWithAdmin();
    expect((await addCategory(a.accessToken, 'Estética')).status).toBe(201);
    expect((await addCategory(b.accessToken, 'Estética')).status).toBe(201);
  });

  it('cliente lista só categorias ativas e não cria nem edita (403)', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    const active = await addCategory(ctx.accessToken, 'Ativa');
    const inactive = await addCategory(ctx.accessToken, 'Inativa');
    await request(app).patch(`/service-categories/${inactive.body.category.id}`).set(auth(ctx.accessToken)).send({ active: false });

    const asClient = await request(app).get('/service-categories').set(auth(client.accessToken));
    expect(asClient.body.data.map((c) => c.name)).toEqual(['Ativa']);
    const asAdmin = await request(app).get('/service-categories').set(auth(ctx.accessToken));
    expect(asAdmin.body.data).toHaveLength(2);

    expect((await addCategory(client.accessToken, 'Intrusa')).status).toBe(403);
    expect((await request(app).patch(`/service-categories/${active.body.category.id}`).set(auth(client.accessToken)).send({ active: false })).status).toBe(403);
  });

  it('empresa A não edita categoria da empresa B (404)', async () => {
    const a = await createCompanyWithAdmin();
    const b = await createCompanyWithAdmin();
    const cat = await addCategory(b.accessToken, 'Da B');
    const res = await request(app).patch(`/service-categories/${cat.body.category.id}`).set(auth(a.accessToken)).send({ active: false });
    expect(res.status).toBe(404);
    expect((await request(app).get('/service-categories').set(auth(a.accessToken))).body.data).toHaveLength(0);
  });
});

describe('CRUD de serviços (administrador)', () => {
  it('cria serviço, devolve preço com 2 casas e salva auditoria', async () => {
    const ctx = await createCompanyWithAdmin();
    const cat = await addCategory(ctx.accessToken, 'Cabelo');
    const res = await addService(ctx.accessToken, {
      name: 'Escova',
      description: 'Escova modelada',
      price: 19.9,
      durationMinutes: 45,
      categoryId: cat.body.category.id,
      imageUrl: 'https://exemplo.com/escova.png',
    });
    expect(res.status).toBe(201);
    expect(res.body.service.price).toBe('19.90');
    expect(res.body.service.category.name).toBe('Cabelo');
    expect(res.body.service.active).toBe(true);

    const log = await prisma.auditLog.findFirst({ where: { companyId: ctx.company.id, action: 'SERVICE_CREATED', entityId: res.body.service.id } });
    expect(log).not.toBeNull();

    const stored = await prisma.service.findUnique({ where: { id: res.body.service.id } });
    expect(stored.price.toFixed(2)).toBe('19.90');
  });

  it('valida preço, duração, URL, nome e campos extras (400)', async () => {
    const ctx = await createCompanyWithAdmin();
    expect((await addService(ctx.accessToken, { price: -1 })).status).toBe(400);
    expect((await addService(ctx.accessToken, { price: 10.999 })).status).toBe(400);
    expect((await addService(ctx.accessToken, { price: '50' })).status).toBe(400);
    expect((await addService(ctx.accessToken, { durationMinutes: 0 })).status).toBe(400);
    expect((await addService(ctx.accessToken, { durationMinutes: 30.5 })).status).toBe(400);
    expect((await addService(ctx.accessToken, { imageUrl: 'javascript:alert(1)' })).status).toBe(400);
    expect((await addService(ctx.accessToken, { imageUrl: 'ftp://x.com/a.png' })).status).toBe(400);
    expect((await addService(ctx.accessToken, { name: 'A' })).status).toBe(400);
    expect((await addService(ctx.accessToken, { companyId: ctx.company.id })).status).toBe(400);
    expect((await request(app).get('/services/123').set(auth(ctx.accessToken))).status).toBe(400);
  });

  it('nome repetido na empresa dá 409 (sem diferenciar maiúsculas)', async () => {
    const ctx = await createCompanyWithAdmin();
    expect((await addService(ctx.accessToken, { name: 'Massagem' })).status).toBe(201);
    expect((await addService(ctx.accessToken, { name: 'massagem' })).status).toBe(409);
  });

  it('rejeita categoria de outra empresa, inexistente ou inativa (400)', async () => {
    const a = await createCompanyWithAdmin();
    const b = await createCompanyWithAdmin();
    const catB = await addCategory(b.accessToken, 'Da B');
    expect((await addService(a.accessToken, { categoryId: catB.body.category.id })).status).toBe(400);
    expect((await addService(a.accessToken, { categoryId: '11111111-1111-4111-8111-111111111111' })).status).toBe(400);

    const catA = await addCategory(a.accessToken, 'Da A');
    await request(app).patch(`/service-categories/${catA.body.category.id}`).set(auth(a.accessToken)).send({ active: false });
    expect((await addService(a.accessToken, { categoryId: catA.body.category.id })).status).toBe(400);
  });

  it('edita preço/duração, remove descrição e categoria com null, e guarda o preço anterior na auditoria', async () => {
    const ctx = await createCompanyWithAdmin();
    const cat = await addCategory(ctx.accessToken, 'Cabelo');
    const created = await addService(ctx.accessToken, { description: 'Texto', price: 50, categoryId: cat.body.category.id });
    const id = created.body.service.id;

    const res = await request(app).patch(`/services/${id}`).set(auth(ctx.accessToken)).send({ price: 65.5, durationMinutes: 40, description: null, categoryId: null });
    expect(res.status).toBe(200);
    expect(res.body.service.price).toBe('65.50');
    expect(res.body.service.durationMinutes).toBe(40);
    expect(res.body.service.description).toBeNull();
    expect(res.body.service.category).toBeNull();

    const log = await prisma.auditLog.findFirst({ where: { companyId: ctx.company.id, action: 'SERVICE_UPDATED', entityId: id } });
    expect(log.details.previousPrice).toBe('50.00');
    expect((await request(app).patch(`/services/${id}`).set(auth(ctx.accessToken)).send({})).status).toBe(400);
  });
});

describe('listagem, busca, filtros e visibilidade', () => {
  it('pagina, busca e filtra por categoria e status', async () => {
    const ctx = await createCompanyWithAdmin();
    const hair = await addCategory(ctx.accessToken, 'Cabelo');
    const skin = await addCategory(ctx.accessToken, 'Pele');
    await addService(ctx.accessToken, { name: 'Corte', categoryId: hair.body.category.id });
    await addService(ctx.accessToken, { name: 'Coloração', categoryId: hair.body.category.id, description: 'Tintura completa' });
    const limpeza = await addService(ctx.accessToken, { name: 'Limpeza de pele', categoryId: skin.body.category.id });
    await request(app).patch(`/services/${limpeza.body.service.id}`).set(auth(ctx.accessToken)).send({ active: false });

    const p1 = await request(app).get('/services?page=1&pageSize=2').set(auth(ctx.accessToken));
    expect(p1.body.total).toBe(3);
    expect(p1.body.data).toHaveLength(2);
    expect((await request(app).get('/services?page=2&pageSize=2').set(auth(ctx.accessToken))).body.data).toHaveLength(1);

    expect((await request(app).get('/services?search=tintura').set(auth(ctx.accessToken))).body.data.map((s) => s.name)).toEqual(['Coloração']);
    expect((await request(app).get(`/services?categoryId=${hair.body.category.id}`).set(auth(ctx.accessToken))).body.total).toBe(2);
    expect((await request(app).get('/services?active=false').set(auth(ctx.accessToken))).body.data.map((s) => s.name)).toEqual(['Limpeza de pele']);
    expect((await request(app).get('/services?pageSize=1000').set(auth(ctx.accessToken))).status).toBe(400);
  });

  it('cliente vê só serviços ativos (lista e detalhe) e não cria nem edita (403)', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    const on = await addService(ctx.accessToken, { name: 'Ativo' });
    const off = await addService(ctx.accessToken, { name: 'Inativo' });
    await request(app).patch(`/services/${off.body.service.id}`).set(auth(ctx.accessToken)).send({ active: false });

    const list = await request(app).get('/services').set(auth(client.accessToken));
    expect(list.body.data.map((s) => s.name)).toEqual(['Ativo']);
    expect((await request(app).get(`/services/${on.body.service.id}`).set(auth(client.accessToken))).status).toBe(200);
    expect((await request(app).get(`/services/${off.body.service.id}`).set(auth(client.accessToken))).status).toBe(404);

    expect((await addService(client.accessToken, { name: 'Intruso' })).status).toBe(403);
    expect((await request(app).patch(`/services/${on.body.service.id}`).set(auth(client.accessToken)).send({ price: 1 })).status).toBe(403);
    expect((await request(app).get('/services')).status).toBe(401);
  });

  it('empresa A não enxerga nem altera serviço da empresa B', async () => {
    const a = await createCompanyWithAdmin();
    const b = await createCompanyWithAdmin();
    const svc = await addService(b.accessToken, { name: 'Da B' });
    const id = svc.body.service.id;

    expect((await request(app).get(`/services/${id}`).set(auth(a.accessToken))).status).toBe(404);
    expect((await request(app).patch(`/services/${id}`).set(auth(a.accessToken)).send({ price: 1 })).status).toBe(404);
    expect((await request(app).get('/services').set(auth(a.accessToken))).body.total).toBe(0);
    expect((await prisma.service.findUnique({ where: { id } })).price.toFixed(2)).toBe('50.00');
  });
});

describe('serviços x profissionais', () => {
  it('define quem executa o serviço e o detalhe mostra os profissionais', async () => {
    const ctx = await createCompanyWithAdmin();
    const svc = await addService(ctx.accessToken, { name: 'Massagem' });
    const p1 = await addProfessional(ctx.accessToken, { name: 'Ana', specialty: 'Massoterapia' });
    const p2 = await addProfessional(ctx.accessToken, { name: 'Bruno' });
    const id = svc.body.service.id;

    const set = await request(app)
      .put(`/services/${id}/professionals`)
      .set(auth(ctx.accessToken))
      .send({ professionalIds: [p1.body.professional.id, p2.body.professional.id, p1.body.professional.id] });
    expect(set.status).toBe(200);
    expect(set.body.service.professionals.map((p) => p.name)).toEqual(['Ana', 'Bruno']);

    const replace = await request(app).put(`/services/${id}/professionals`).set(auth(ctx.accessToken)).send({ professionalIds: [p2.body.professional.id] });
    expect(replace.body.service.professionals.map((p) => p.name)).toEqual(['Bruno']);

    const clear = await request(app).put(`/services/${id}/professionals`).set(auth(ctx.accessToken)).send({ professionalIds: [] });
    expect(clear.body.service.professionals).toEqual([]);

    const log = await prisma.auditLog.findFirst({ where: { companyId: ctx.company.id, action: 'SERVICE_PROFESSIONALS_CHANGED', entityId: id } });
    expect(log).not.toBeNull();
  });

  it('rejeita profissional de outra empresa, inexistente ou inativo (400)', async () => {
    const a = await createCompanyWithAdmin();
    const b = await createCompanyWithAdmin();
    const svc = await addService(a.accessToken, { name: 'Serviço A' });
    const id = svc.body.service.id;
    const proB = await addProfessional(b.accessToken);
    const proA = await addProfessional(a.accessToken);

    const put = (ids) => request(app).put(`/services/${id}/professionals`).set(auth(a.accessToken)).send({ professionalIds: ids });
    expect((await put([proB.body.professional.id])).status).toBe(400);
    expect((await put(['11111111-1111-4111-8111-111111111111'])).status).toBe(400);

    await request(app).patch(`/professionals/${proA.body.professional.id}`).set(auth(a.accessToken)).send({ active: false });
    expect((await put([proA.body.professional.id])).status).toBe(400);
    expect((await request(app).put(`/services/${id}/professionals`).set(auth(a.accessToken)).send({ professionalIds: ['abc'] })).status).toBe(400);
  });

  it('empresa A não vincula profissionais a serviço da empresa B (404)', async () => {
    const a = await createCompanyWithAdmin();
    const b = await createCompanyWithAdmin();
    const svcB = await addService(b.accessToken, { name: 'Da B' });
    const res = await request(app).put(`/services/${svcB.body.service.id}/professionals`).set(auth(a.accessToken)).send({ professionalIds: [] });
    expect(res.status).toBe(404);
  });

  it('CLIENT não altera vínculos (403)', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    const svc = await addService(ctx.accessToken, { name: 'Qualquer' });
    const res = await request(app).put(`/services/${svc.body.service.id}/professionals`).set(auth(client.accessToken)).send({ professionalIds: [] });
    expect(res.status).toBe(403);
  });

  it('define serviços a partir do profissional, e o profissional os consulta em /professionals/me/services', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    const s1 = await addService(ctx.accessToken, { name: 'Serviço 1', price: 30 });
    const s2 = await addService(ctx.accessToken, { name: 'Serviço 2', price: 40 });
    await addProfessional(ctx.accessToken, { name: 'Dra. Eu', email: 'eu-svc@example.com' });
    const pro = await prisma.professional.findFirst({ where: { companyId: ctx.company.id } });

    const set = await request(app).put(`/professionals/${pro.id}/services`).set(auth(ctx.accessToken)).send({ serviceIds: [s1.body.service.id, s2.body.service.id] });
    expect(set.status).toBe(200);
    expect(set.body.data.map((s) => s.name)).toEqual(['Serviço 1', 'Serviço 2']);

    const login = await request(app).post('/auth/login').send({ companySlug: ctx.slug, email: 'eu-svc@example.com', password: PASSWORD });
    const mine = await request(app).get('/professionals/me/services').set(auth(login.body.accessToken));
    expect(mine.status).toBe(200);
    expect(mine.body.data).toHaveLength(2);
    expect((await request(app).get('/professionals/me/services').set(auth(client.accessToken))).status).toBe(403);

    // Cliente consulta os serviços do profissional; serviço desativado some para ele, não para o admin.
    await request(app).patch(`/services/${s2.body.service.id}`).set(auth(ctx.accessToken)).send({ active: false });
    const asClient = await request(app).get(`/professionals/${pro.id}/services`).set(auth(client.accessToken));
    expect(asClient.body.data.map((s) => s.name)).toEqual(['Serviço 1']);
    const asAdmin = await request(app).get(`/professionals/${pro.id}/services`).set(auth(ctx.accessToken));
    expect(asAdmin.body.data).toHaveLength(2);

    // Filtro de serviços por profissional.
    const filtered = await request(app).get(`/services?professionalId=${pro.id}`).set(auth(ctx.accessToken));
    expect(filtered.body.total).toBe(2);
  });

  it('serviço inativo não pode ser vinculado a profissional (400); outro perfil não define serviços (403)', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    const svc = await addService(ctx.accessToken, { name: 'Desativado' });
    await request(app).patch(`/services/${svc.body.service.id}`).set(auth(ctx.accessToken)).send({ active: false });
    const pro = await addProfessional(ctx.accessToken);
    const id = pro.body.professional.id;

    expect((await request(app).put(`/professionals/${id}/services`).set(auth(ctx.accessToken)).send({ serviceIds: [svc.body.service.id] })).status).toBe(400);
    expect((await request(app).put(`/professionals/${id}/services`).set(auth(client.accessToken)).send({ serviceIds: [] })).status).toBe(403);
  });

  it('empresa A não consulta serviços de profissional da empresa B (404)', async () => {
    const a = await createCompanyWithAdmin();
    const b = await createCompanyWithAdmin();
    const proB = await addProfessional(b.accessToken);
    expect((await request(app).get(`/professionals/${proB.body.professional.id}/services`).set(auth(a.accessToken))).status).toBe(404);
    expect((await request(app).put(`/professionals/${proB.body.professional.id}/services`).set(auth(a.accessToken)).send({ serviceIds: [] })).status).toBe(404);
  });
});
