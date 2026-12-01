import { describe, it, expect, afterAll } from 'vitest';
import { request, app, prisma, cleanupTestData, createCompanyWithAdmin, createClient, createUserAs, PASSWORD } from './helpers.js';

// Testes de integração: precisam do PostgreSQL rodando e das migrations aplicadas.
afterAll(async () => {
  await cleanupTestData();
  await prisma.$disconnect();
});

const auth = (token) => ({ Authorization: `Bearer ${token}` });

describe('cadastro e login', () => {
  it('cria empresa + administrador sem expor passwordHash', async () => {
    const ctx = await createCompanyWithAdmin();
    expect(ctx.company.slug).toBe(ctx.slug);
    expect(ctx.admin.role).toBe('ADMIN');
    expect(JSON.stringify(ctx.admin)).not.toMatch(/password/i);
  });

  it('rejeita slug de empresa repetido (409)', async () => {
    const ctx = await createCompanyWithAdmin();
    const res = await request(app)
      .post('/auth/register-company')
      .send({ companyName: 'Outra', slug: ctx.slug, name: 'Fulano', email: 'outro@example.com', password: PASSWORD });
    expect(res.status).toBe(409);
  });

  it('cadastro público cria apenas CLIENT', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    expect(client.user.role).toBe('CLIENT');
  });

  it('cadastro público rejeita campo "role" (400)', async () => {
    const ctx = await createCompanyWithAdmin();
    const res = await request(app)
      .post('/auth/register')
      .send({ companySlug: ctx.slug, name: 'Espertinho', email: 'esperto@example.com', password: PASSWORD, role: 'ADMIN' });
    expect(res.status).toBe(400);
  });

  it('valida senha fraca (400)', async () => {
    const ctx = await createCompanyWithAdmin();
    const res = await request(app)
      .post('/auth/register')
      .send({ companySlug: ctx.slug, name: 'Fulano', email: 'fraca@example.com', password: 'abc' });
    expect(res.status).toBe(400);
  });

  it('login com senha errada retorna 401 com mensagem genérica', async () => {
    const ctx = await createCompanyWithAdmin();
    const res = await request(app).post('/auth/login').send({ companySlug: ctx.slug, email: ctx.email, password: 'Errada1234' });
    expect(res.status).toBe(401);
    const unknown = await request(app).post('/auth/login').send({ companySlug: ctx.slug, email: 'nao@existe.com', password: PASSWORD });
    expect(unknown.status).toBe(401);
    expect(unknown.body.message).toBe(res.body.message);
  });

  it('permite o mesmo e-mail em empresas diferentes', async () => {
    const a = await createCompanyWithAdmin();
    const b = await createCompanyWithAdmin();
    const email = 'compartilhado@example.com';
    const ra = await request(app).post('/auth/register').send({ companySlug: a.slug, name: 'Fulano', email, password: PASSWORD });
    const rb = await request(app).post('/auth/register').send({ companySlug: b.slug, name: 'Fulano', email, password: PASSWORD });
    expect(ra.status).toBe(201);
    expect(rb.status).toBe(201);
  });
});

describe('proteção de rotas e permissões por perfil', () => {
  it('sem token retorna 401; token inválido retorna 401', async () => {
    expect((await request(app).get('/users')).status).toBe(401);
    expect((await request(app).get('/users').set(auth('lixo'))).status).toBe(401);
  });

  it('GET /auth/me devolve o usuário logado', async () => {
    const ctx = await createCompanyWithAdmin();
    const res = await request(app).get('/auth/me').set(auth(ctx.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(ctx.email);
  });

  it('CLIENT e PROFESSIONAL não acessam /users (403); ADMIN acessa', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    const pro = await createUserAs(ctx.accessToken, ctx.slug, 'PROFESSIONAL');
    expect((await request(app).get('/users').set(auth(client.accessToken))).status).toBe(403);
    expect((await request(app).get('/users').set(auth(pro.accessToken))).status).toBe(403);
    const ok = await request(app).get('/users').set(auth(ctx.accessToken));
    expect(ok.status).toBe(200);
    expect(JSON.stringify(ok.body)).not.toMatch(/passwordHash/i);
  });

  it('cliente não consegue se promover a ADMIN', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    const res = await request(app).patch(`/users/${client.user.id}`).set(auth(client.accessToken)).send({ role: 'ADMIN' });
    expect(res.status).toBe(403);
    const inDb = await prisma.user.findUnique({ where: { id: client.user.id } });
    expect(inDb.role).toBe('CLIENT');
  });

  it('admin não altera o próprio perfil (409)', async () => {
    const ctx = await createCompanyWithAdmin();
    const res = await request(app).patch(`/users/${ctx.admin.id}`).set(auth(ctx.accessToken)).send({ role: 'CLIENT' });
    expect(res.status).toBe(409);
  });

  it('admin altera perfil de outro usuário e isso gera auditoria', async () => {
    const ctx = await createCompanyWithAdmin();
    const client = await createClient(ctx.slug);
    const res = await request(app).patch(`/users/${client.user.id}`).set(auth(ctx.accessToken)).send({ role: 'PROFESSIONAL' });
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('PROFESSIONAL');
    const log = await prisma.auditLog.findFirst({ where: { companyId: ctx.company.id, action: 'USER_ROLE_CHANGED', entityId: client.user.id } });
    expect(log).not.toBeNull();
    expect(log.actorId).toBe(ctx.admin.id);
  });
});

describe('isolamento entre empresas', () => {
  it('admin da empresa A não lê, nem altera usuário da empresa B', async () => {
    const a = await createCompanyWithAdmin();
    const b = await createCompanyWithAdmin();
    const userB = await createClient(b.slug);

    const get = await request(app).get(`/users/${userB.user.id}`).set(auth(a.accessToken));
    expect(get.status).toBe(404);

    const patch = await request(app).patch(`/users/${userB.user.id}`).set(auth(a.accessToken)).send({ active: false });
    expect(patch.status).toBe(404);
    const inDb = await prisma.user.findUnique({ where: { id: userB.user.id } });
    expect(inDb.active).toBe(true);
  });

  it('listagem mostra somente usuários da própria empresa', async () => {
    const a = await createCompanyWithAdmin();
    const b = await createCompanyWithAdmin();
    await createClient(b.slug);
    const res = await request(app).get('/users').set(auth(a.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(1);
    expect(res.body.data.every((u) => u.companyId === a.company.id)).toBe(true);
  });

  it('não é possível criar usuário em outra empresa enviando companyId (400)', async () => {
    const a = await createCompanyWithAdmin();
    const b = await createCompanyWithAdmin();
    const res = await request(app)
      .post('/users')
      .set(auth(a.accessToken))
      .send({ name: 'Intruso', email: 'intruso@example.com', password: PASSWORD, role: 'CLIENT', companyId: b.company.id });
    expect(res.status).toBe(400);
  });
});

describe('sessões (refresh token) e desativação', () => {
  it('refresh rotaciona o token e o antigo deixa de valer', async () => {
    const ctx = await createCompanyWithAdmin();
    const r1 = await request(app).post('/auth/refresh').send({ refreshToken: ctx.refreshToken });
    expect(r1.status).toBe(200);
    expect(r1.body.refreshToken).not.toBe(ctx.refreshToken);

    const reuse = await request(app).post('/auth/refresh').send({ refreshToken: ctx.refreshToken });
    expect(reuse.status).toBe(401);

    // Reutilização do token antigo derruba também o token novo.
    const afterReuse = await request(app).post('/auth/refresh').send({ refreshToken: r1.body.refreshToken });
    expect(afterReuse.status).toBe(401);
  });

  it('CONCORRÊNCIA: dois refresh simultâneos com o mesmo token geram só uma sessão nova', async () => {
    const ctx = await createCompanyWithAdmin();
    const results = await Promise.all([
      request(app).post('/auth/refresh').send({ refreshToken: ctx.refreshToken }),
      request(app).post('/auth/refresh').send({ refreshToken: ctx.refreshToken }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it('logout invalida o refresh token', async () => {
    const ctx = await createCompanyWithAdmin();
    const out = await request(app).post('/auth/logout').send({ refreshToken: ctx.refreshToken });
    expect(out.status).toBe(204);
    const res = await request(app).post('/auth/refresh').send({ refreshToken: ctx.refreshToken });
    expect(res.status).toBe(401);
  });

  it('usuário desativado perde acesso imediatamente', async () => {
    const ctx = await createCompanyWithAdmin();
    const pro = await createUserAs(ctx.accessToken, ctx.slug, 'PROFESSIONAL');
    expect((await request(app).get('/auth/me').set(auth(pro.accessToken))).status).toBe(200);

    const off = await request(app).patch(`/users/${pro.user.id}`).set(auth(ctx.accessToken)).send({ active: false });
    expect(off.status).toBe(200);

    expect((await request(app).get('/auth/me').set(auth(pro.accessToken))).status).toBe(401);
    expect((await request(app).post('/auth/refresh').send({ refreshToken: pro.refreshToken })).status).toBe(401);
    expect((await request(app).post('/auth/login').send({ companySlug: ctx.slug, email: pro.email, password: PASSWORD })).status).toBe(401);
  });
});

describe('auditoria', () => {
  it('registra ações e nunca grava senha, hash ou token', async () => {
    const ctx = await createCompanyWithAdmin();
    await createClient(ctx.slug);
    const logs = await prisma.auditLog.findMany({ where: { companyId: ctx.company.id } });
    expect(logs.length).toBeGreaterThan(0);
    expect(JSON.stringify(logs)).not.toMatch(/password|hash|token/i);
  });
});

describe('troca e redefinição de senha', () => {
  const NEW_PASSWORD = 'NovaSenha567';
  const login = (ctx, password) => request(app).post('/auth/login').send({ companySlug: ctx.slug, email: ctx.email, password });

  it('troca a própria senha: nova vale, antiga não; outras sessões caem e a atual continua com tokens novos', async () => {
    const ctx = await createCompanyWithAdmin();
    const res = await request(app).post('/auth/change-password').set(auth(ctx.accessToken)).send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash/);

    expect((await login(ctx, PASSWORD)).status).toBe(401);
    expect((await login(ctx, NEW_PASSWORD)).status).toBe(200);
    // refresh token antigo (outro aparelho) foi encerrado; o novo, devolvido na troca, funciona
    expect((await request(app).post('/auth/refresh').send({ refreshToken: ctx.refreshToken })).status).toBe(401);
    expect((await request(app).post('/auth/refresh').send({ refreshToken: res.body.refreshToken })).status).toBe(200);

    const log = await prisma.auditLog.findFirst({ where: { companyId: ctx.company.id, action: 'CREDENTIALS_CHANGED' } });
    expect(log).toBeTruthy();
    expect(JSON.stringify(await prisma.auditLog.findMany({ where: { companyId: ctx.company.id } }))).not.toContain(NEW_PASSWORD);
  });

  it('recusa senha atual errada (400), nova igual à atual, nova fraca, campos extras e sem login', async () => {
    const ctx = await createCompanyWithAdmin();
    const send = (body, token = ctx.accessToken) => request(app).post('/auth/change-password').set(auth(token)).send(body);
    expect((await send({ currentPassword: 'Errada12345', newPassword: NEW_PASSWORD })).status).toBe(400);
    expect((await send({ currentPassword: PASSWORD, newPassword: PASSWORD })).status).toBe(400);
    expect((await send({ currentPassword: PASSWORD, newPassword: 'curta1' })).status).toBe(400);
    expect((await send({ currentPassword: PASSWORD, newPassword: 'somenteletras' })).status).toBe(400);
    expect((await send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD, role: 'ADMIN' })).status).toBe(400);
    expect((await request(app).post('/auth/change-password').send({ currentPassword: PASSWORD, newPassword: NEW_PASSWORD })).status).toBe(401);
    expect((await login(ctx, PASSWORD)).status).toBe(200); // nada mudou
  });

  it('administrador redefine a senha de outro usuário; sessões dele caem; regras de acesso', async () => {
    const ctx = await createCompanyWithAdmin();
    const other = await createCompanyWithAdmin();
    const pro = await createUserAs(ctx.accessToken, ctx.slug, 'PROFESSIONAL');
    const reset = (token, id, newPassword = NEW_PASSWORD) => request(app).post(`/users/${id}/reset-password`).set(auth(token)).send({ newPassword });

    expect((await reset(ctx.accessToken, pro.user.id)).status).toBe(204);
    const asPro = (password) => request(app).post('/auth/login').send({ companySlug: ctx.slug, email: pro.email, password });
    expect((await asPro(PASSWORD)).status).toBe(401);
    expect((await asPro(NEW_PASSWORD)).status).toBe(200);
    expect((await request(app).post('/auth/refresh').send({ refreshToken: pro.refreshToken })).status).toBe(401);

    expect((await reset(ctx.accessToken, ctx.admin.id)).status).toBe(409); // a própria: use change-password
    expect((await reset(other.accessToken, pro.user.id)).status).toBe(404); // outra empresa
    expect((await reset(pro.accessToken, ctx.admin.id)).status).toBe(403); // não administrador
    expect((await reset(ctx.accessToken, pro.user.id, 'fraca')).status).toBe(400);
    expect(await prisma.auditLog.count({ where: { companyId: ctx.company.id, action: 'CREDENTIALS_RESET', entityId: pro.user.id } })).toBe(1);
  });
});
