import { describe, it, expect, afterAll } from 'vitest';
import { request, app, prisma, cleanupTestData, createCompanyWithAdmin, createClient, createUserAs, PASSWORD } from './helpers.js';

// Testes de integração: precisam do PostgreSQL com as migrations aplicadas.
afterAll(async () => {
  await cleanupTestData();
  await prisma.$disconnect();
});

const auth = (token) => ({ Authorization: `Bearer ${token}` });

const addClient = (token, data) => request(app).post('/clients').set(auth(token)).send(data);

describe('CRUD de clientes (administrador)', () => {
  it('cria cliente sem conta de acesso e lê pelo id', async () => {
    const ctx = await createCompanyWithAdmin();
    const created = await addClient(ctx.accessToken, { name: 'Maria Silva', email: 'maria@example.com', phone: '(11) 99999-1234' });
    expect(created.status).toBe(201);
    expect(created.body.client.userId).toBeNull();
    expect(created.body.client.active).toBe(true);

    const get = await request(app).get(`/clients/${created.body.client.id}`).set(auth(ctx.accessToken));
    expect(get.status).toBe(200);
    expect(get.body.client.name).toBe('Maria Silva');
  });

  it('aceita cliente só com nome (e-mail e telefone opcionais)', async () => {
    const ctx = await createCompanyWithAdmin();
    const res = await addClient(ctx.accessToken, { name: 'Sem Contato' });
    expect(res.status).toBe(201);
    // Dois clientes sem e-mail não podem colidir.
    const second = await addClient(ctx.accessToken, { name: 'Outro Sem Contato' });
    expect(second.status).toBe(201);
  });

  it('rejeita e-mail duplicado na mesma empresa (409), mas aceita em outra empresa', async () => {
    const a = await createCompanyWithAdmin();
    const b = await createCompanyWithAdmin();
    expect((await addClient(a.accessToken, { name: 'Fulano', email: 'dup@example.com' })).status).toBe(201);
    expect((await addClient(a.accessToken, { name: 'Fulano 2', email: 'dup@example.com' })).status).toBe(409);
    expect((await addClient(b.accessToken, { name: 'Fulano', email: 'dup@example.com' })).status).toBe(201);
  });

  it('valida os dados (400): nome curto, e-mail, telefone, campos extras, id inválido', async () => {
    const ctx = await createCompanyWithAdmin();
    expect((await addClient(ctx.accessToken, { name: 'A' })).status).toBe(400);
    expect((await addClient(ctx.accessToken, { name: 'Fulano', email: 'nao-e-email' })).status).toBe(400);
    expect((await addClient(ctx.accessToken, { name: 'Fulano', phone: 'abc' })).status).toBe(400);
    expect((await addClient(ctx.accessToken, { name: 'Fulano', companyId: ctx.company.id })).status).toBe(400);
    expect((await request(app).get('/clients/123').set(auth(ctx.accessToken))).status).toBe(400);
  });

  it('edita dados, apaga telefone com null e registra auditoria', async () => {
    const ctx = await createCompanyWithAdmin();
    const { body } = await addClient(ctx.accessToken, { name: 'Joao Souza', phone: '11 98888-7777' });
    const id = body.client.id;

    const res = await request(app).patch(`/clients/${id}`).set(auth(ctx.accessToken)).send({ name: 'João de Souza', phone: null });
    expect(res.status).toBe(200);
    expect(res.body.client.name).toBe('João de Souza');
    expect(res.body.client.phone).toBeNull();

    const log = await prisma.auditLog.findFirst({ where: { companyId: ctx.company.id, action: 'CLIENT_UPDATED', entityId: id } });
    expect(log).not.toBeNull();
    expect((await request(app).patch(`/clients/${id}`).set(auth(ctx.accessToken)).send({})).status).toBe(400);
  });
});

describe('busca, filtros e paginação', () => {
  it('pagina, busca por nome, e-mail e telefone, e filtra por status', async () => {
    const ctx = await createCompanyWithAdmin();
    const ids = [];
    for (const [name, email, phone] of [
      ['Ana Lima', 'ana@example.com', '11 90000-0001'],
      ['Bruno Costa', 'bruno@example.com', '11 90000-0002'],
      ['Carla Dias', 'carla@example.com', '21 90000-0003'],
    ]) {
      const r = await addClient(ctx.accessToken, { name, email, phone });
      ids.push(r.body.client.id);
    }
    await request(app).patch(`/clients/${ids[2]}`).set(auth(ctx.accessToken)).send({ active: false });

    const page1 = await request(app).get('/clients?page=1&pageSize=2').set(auth(ctx.accessToken));
    expect(page1.body.total).toBe(3);
    expect(page1.body.data).toHaveLength(2);
    const page2 = await request(app).get('/clients?page=2&pageSize=2').set(auth(ctx.accessToken));
    expect(page2.body.data).toHaveLength(1);

    const byName = await request(app).get('/clients?search=bruno').set(auth(ctx.accessToken));
    expect(byName.body.data.map((c) => c.name)).toEqual(['Bruno Costa']);
    const byEmail = await request(app).get('/clients?search=carla@').set(auth(ctx.accessToken));
    expect(byEmail.body.total).toBe(1);
    const byPhone = await request(app).get('/clients?search=90000-0001').set(auth(ctx.accessToken));
    expect(byPhone.body.data.map((c) => c.name)).toEqual(['Ana Lima']);

    const inactive = await request(app).get('/clients?active=false').set(auth(ctx.accessToken));
    expect(inactive.body.data.map((c) => c.name)).toEqual(['Carla Dias']);
    const activeOnes = await request(app).get('/clients?active=true').set(auth(ctx.accessToken));
    expect(activeOnes.body.total).toBe(2);
  });

  it('rejeita paginação inválida (400)', async () => {
    const ctx = await createCompanyWithAdmin();
    expect((await request(app).get('/clients?page=0').set(auth(ctx.accessToken))).status).toBe(400);
    expect((await request(app).get('/clients?pageSize=1000').set(auth(ctx.accessToken))).status).toBe(400);
  });
});

describe('permissões e isolamento entre empresas', () => {
  it('CLIENT e PROFESSIONAL não acessam a gestão de clientes (403); sem token (401)', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    const pro = await createUserAs(ctx.accessToken, ctx.slug, 'PROFESSIONAL');
    expect((await request(app).get('/clients')).status).toBe(401);
    expect((await request(app).get('/clients').set(auth(client.accessToken))).status).toBe(403);
    expect((await request(app).get('/clients').set(auth(pro.accessToken))).status).toBe(403);
    expect((await addClient(client.accessToken, { name: 'Intruso' })).status).toBe(403);
  });

  it('admin da empresa A não lê, nem edita cliente da empresa B', async () => {
    const a = await createCompanyWithAdmin();
    const b = await createCompanyWithAdmin();
    const created = await addClient(b.accessToken, { name: 'Cliente da B', email: 'b@example.com' });
    const id = created.body.client.id;

    expect((await request(app).get(`/clients/${id}`).set(auth(a.accessToken))).status).toBe(404);
    expect((await request(app).patch(`/clients/${id}`).set(auth(a.accessToken)).send({ active: false })).status).toBe(404);
    const inDb = await prisma.client.findUnique({ where: { id } });
    expect(inDb.active).toBe(true);

    const list = await request(app).get('/clients').set(auth(a.accessToken));
    expect(list.body.total).toBe(0);
  });
});

describe('clientes com conta de acesso', () => {
  it('cliente que se cadastra sozinho aparece na lista do administrador', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    const list = await request(app).get('/clients').set(auth(ctx.accessToken));
    expect(list.body.total).toBe(1);
    expect(list.body.data[0].userId).toBe(client.user.id);
    expect(list.body.data[0].email).toBe(client.email);
  });

  it('cliente consulta e edita o próprio cadastro, mas não pode se desativar', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);

    const me = await request(app).get('/clients/me').set(auth(client.accessToken));
    expect(me.status).toBe(200);
    expect(me.body.client.email).toBe(client.email);

    const edit = await request(app).patch('/clients/me').set(auth(client.accessToken)).send({ name: 'Novo Nome', phone: '11 97777-6666' });
    expect(edit.status).toBe(200);
    expect(edit.body.client.name).toBe('Novo Nome');
    const meAuth = await request(app).get('/auth/me').set(auth(client.accessToken));
    expect(meAuth.body.user.name).toBe('Novo Nome');

    expect((await request(app).patch('/clients/me').set(auth(client.accessToken)).send({ active: false })).status).toBe(400);
    expect((await request(app).get('/clients/me').set(auth(ctx.accessToken))).status).toBe(403);
  });

  it('desativar o cliente bloqueia o login dele; reativar libera', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    const row = await prisma.client.findUnique({ where: { userId: client.user.id } });

    const off = await request(app).patch(`/clients/${row.id}`).set(auth(ctx.accessToken)).send({ active: false });
    expect(off.status).toBe(200);
    expect((await request(app).get('/auth/me').set(auth(client.accessToken))).status).toBe(401);
    expect((await request(app).post('/auth/login').send({ companySlug: ctx.slug, email: client.email, password: PASSWORD })).status).toBe(401);

    await request(app).patch(`/clients/${row.id}`).set(auth(ctx.accessToken)).send({ active: true });
    expect((await request(app).post('/auth/login').send({ companySlug: ctx.slug, email: client.email, password: PASSWORD })).status).toBe(200);
  });

  it('não altera o e-mail de login de um cliente com conta (409)', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    const row = await prisma.client.findUnique({ where: { userId: client.user.id } });
    const res = await request(app).patch(`/clients/${row.id}`).set(auth(ctx.accessToken)).send({ email: 'novo@example.com' });
    expect(res.status).toBe(409);
  });
});
