import { describe, it, expect, afterAll } from 'vitest';
import { cleanupTestData } from './helpers.js';
import { request, app, prisma, createClient, auth, at, futureDate, setup, book, bookAndConfirm, shiftTo } from './bookingHelpers.js';

// Testes de integração: precisam do PostgreSQL com as migrations aplicadas.
afterAll(async () => {
  await cleanupTestData();
  await prisma.$disconnect();
});

const get = (token, path) => request(app).get(path).set(auth(token));
const post = (token, path, body) => request(app).post(path).set(auth(token)).send(body ?? {});
const mine = async (token, qs = '') => (await get(token, `/notifications${qs}`)).body;
const types = async (token) => (await mine(token)).data.map((n) => n.type);

describe('notificações dos agendamentos', () => {
  it('novo agendamento avisa o profissional (e não o próprio autor)', async () => {
    const s = await setup();
    const created = await book(s.client.accessToken, s, at(futureDate(), '09:00'));
    expect(created.status).toBe(201);

    const pro = await mine(s.proToken);
    expect(pro.total).toBe(1);
    expect(pro.unread).toBe(1);
    expect(pro.data[0]).toMatchObject({ type: 'APPOINTMENT_CREATED', title: 'Novo agendamento', readAt: null, appointmentId: created.body.appointment.id });
    expect(pro.data[0].message).toMatch(/^Corte em \d{2}\/\d{2}\/\d{4} 09:00 \(cliente: Cliente Teste\) foi agendado\.$/);
    expect((await mine(s.client.accessToken)).total).toBe(0); // quem agendou não é avisado
    expect((await mine(s.accessToken)).total).toBe(0); // administrador não recebe avisos do dia a dia
  });

  it('confirmar avisa o cliente; iniciar não avisa; concluir avisa o cliente', async () => {
    const s = await setup();
    const id = await bookAndConfirm(s, at(futureDate(), '09:00'));
    expect(await types(s.client.accessToken)).toEqual(['APPOINTMENT_CONFIRMED']);

    await shiftTo(id, 5);
    await post(s.proToken, `/appointments/${id}/start`);
    expect((await mine(s.client.accessToken)).total).toBe(1); // iniciar não gera aviso
    await post(s.proToken, `/appointments/${id}/complete`);
    expect(await types(s.client.accessToken)).toEqual(['APPOINTMENT_COMPLETED', 'APPOINTMENT_CONFIRMED']);
  });

  it('cancelamento pelo cliente avisa o profissional, sem vazar o motivo', async () => {
    const s = await setup();
    const id = (await book(s.client.accessToken, s, at(futureDate(), '10:00'))).body.appointment.id;
    await post(s.client.accessToken, `/appointments/${id}/cancel`, { reason: 'Motivo bem pessoal XYZ' });
    const pro = await mine(s.proToken);
    expect(pro.data.map((n) => n.type)).toContain('APPOINTMENT_CANCELLED');
    expect(JSON.stringify(pro)).not.toContain('Motivo bem pessoal');
  });

  it('remarcação avisa o profissional', async () => {
    const s = await setup();
    const id = (await book(s.client.accessToken, s, at(futureDate(), '10:00'))).body.appointment.id;
    const res = await post(s.client.accessToken, `/appointments/${id}/reschedule`, { startsAt: at(futureDate(), '14:00') });
    expect(res.status).toBe(200);
    expect((await mine(s.proToken)).data.map((n) => n.type)).toContain('APPOINTMENT_RESCHEDULED');
  });

  it('falta registrada avisa o cliente', async () => {
    const s = await setup();
    const id = await bookAndConfirm(s, at(futureDate(), '09:00'));
    await shiftTo(id, -45);
    expect((await post(s.proToken, `/appointments/${id}/no-show`)).status).toBe(200);
    expect(await types(s.client.accessToken)).toContain('APPOINTMENT_NO_SHOW');
  });

  it('operação que falha não deixa notificação (conflito de horário)', async () => {
    const s = await setup();
    const other = await createClient(s.slug);
    expect((await book(s.client.accessToken, s, at(futureDate(), '09:00'))).status).toBe(201);
    expect((await book(other.accessToken, s, at(futureDate(), '09:00'))).status).toBe(409);
    expect((await mine(s.proToken)).total).toBe(1);
  });
});

describe('notificações de pagamento', () => {
  it('recebimento e estorno avisam o cliente com o valor', async () => {
    const s = await setup();
    const id = await bookAndConfirm(s, at(futureDate(), '09:00'));
    await shiftTo(id, 5);
    await post(s.proToken, `/appointments/${id}/start`);
    await post(s.proToken, `/appointments/${id}/complete`);
    const paymentId = (await get(s.accessToken, '/payments')).body.data[0].id;

    await post(s.accessToken, `/payments/${paymentId}/entries`, { type: 'RECEIPT', amount: 20, method: 'PIX' });
    await post(s.accessToken, `/payments/${paymentId}/entries`, { type: 'REFUND', amount: 5.5, method: 'PIX' });
    const list = (await mine(s.client.accessToken)).data;
    const receipt = list.find((n) => n.type === 'PAYMENT_RECEIPT');
    const refund = list.find((n) => n.type === 'PAYMENT_REFUND');
    expect(receipt.message).toBe('Recebemos R$ 20,00. Obrigado!');
    expect(refund.message).toBe('Foi registrado um estorno de R$ 5,50.');
  });
});

describe('ler e organizar notificações', () => {
  it('contador, filtro de não lidas, marcar uma e marcar todas (idempotente)', async () => {
    const s = await setup();
    await book(s.client.accessToken, s, at(futureDate(), '09:00'));
    await book(s.client.accessToken, s, at(futureDate(), '10:00'));
    expect((await get(s.proToken, '/notifications/unread-count')).body).toEqual({ unread: 2 });

    const [first] = (await mine(s.proToken)).data;
    const read = await post(s.proToken, `/notifications/${first.id}/read`);
    expect(read.status).toBe(200);
    expect(read.body.notification.readAt).toBeTruthy();
    const again = await post(s.proToken, `/notifications/${first.id}/read`);
    expect(again.body.notification.readAt).toBe(read.body.notification.readAt); // não muda a 1ª leitura

    const unread = await mine(s.proToken, '?unread=true');
    expect(unread.total).toBe(1);
    expect(unread.unread).toBe(1);
    expect((await mine(s.proToken)).total).toBe(2);

    expect((await post(s.proToken, '/notifications/read-all')).body).toEqual({ updated: 1 });
    expect((await get(s.proToken, '/notifications/unread-count')).body).toEqual({ unread: 0 });
    expect((await post(s.proToken, '/notifications/read-all')).body).toEqual({ updated: 0 });
  });

  it('paginação e validações', async () => {
    const s = await setup();
    for (const h of ['09:00', '10:00', '11:00']) await book(s.client.accessToken, s, at(futureDate(), h));
    const page = await mine(s.proToken, '?pageSize=2&page=2');
    expect(page.data).toHaveLength(1);
    expect(page.total).toBe(3);
    expect((await get(s.proToken, '/notifications?pageSize=1000')).status).toBe(400);
    expect((await get(s.proToken, '/notifications?unread=talvez')).status).toBe(400);
    expect((await post(s.proToken, '/notifications/123/read')).status).toBe(400);
    expect((await request(app).get('/notifications')).status).toBe(401);
  });

  it('ninguém lê nem altera notificação de outra pessoa ou de outra empresa (404)', async () => {
    const a = await setup();
    const b = await setup();
    await book(a.client.accessToken, a, at(futureDate(), '09:00'));
    await book(b.client.accessToken, b, at(futureDate(), '09:00'));
    const [n] = (await mine(a.proToken)).data;

    expect((await post(a.accessToken, `/notifications/${n.id}/read`)).status).toBe(404); // outro usuário, mesma empresa
    expect((await post(b.proToken, `/notifications/${n.id}/read`)).status).toBe(404); // outra empresa
    expect((await post(a.client.accessToken, `/notifications/${n.id}/read`)).status).toBe(404);
    expect((await prisma.notification.findUnique({ where: { id: n.id } })).readAt).toBeNull();
    // "read-all" de um usuário não mexe nas notificações dos outros
    await post(b.proToken, '/notifications/read-all');
    expect((await get(a.proToken, '/notifications/unread-count')).body.unread).toBe(1);
  });
});

describe('consulta da auditoria', () => {
  it('administrador lista com ator, filtros e paginação; nunca aparece senha, hash ou token', async () => {
    const s = await setup();
    const id = await bookAndConfirm(s, at(futureDate(), '09:00'));
    const all = await get(s.accessToken, '/audit-logs?pageSize=100');
    expect(all.status).toBe(200);
    expect(all.body.total).toBeGreaterThan(5);
    expect(JSON.stringify(all.body)).not.toMatch(/password|hash|token/i);
    const dates = all.body.data.map((l) => l.createdAt);
    expect([...dates].sort().reverse()).toEqual(dates); // mais recente primeiro

    const confirmed = await get(s.accessToken, `/audit-logs?action=APPOINTMENT_CONFIRMED&entityId=${id}`);
    expect(confirmed.body.total).toBe(1);
    expect(confirmed.body.data[0]).toMatchObject({ entity: 'Appointment', entityId: id, actor: { name: 'Profissional Teste', role: 'PROFESSIONAL' } });

    expect((await get(s.accessToken, '/audit-logs?entity=Appointment')).body.data.every((l) => l.entity === 'Appointment')).toBe(true);
    expect((await get(s.accessToken, `/audit-logs?actorId=${s.admin.id}&action=USER_LOGIN`)).body.total).toBeGreaterThan(0);
    expect((await get(s.accessToken, '/audit-logs?pageSize=2')).body.data).toHaveLength(2);
    expect((await get(s.accessToken, '/audit-logs?page=2&pageSize=2')).body.data).toHaveLength(2);
    expect((await get(s.accessToken, '/audit-logs?actorId=1')).status).toBe(400);
    expect((await get(s.accessToken, '/audit-logs?pageSize=1000')).status).toBe(400);
  });

  it('registra login com sucesso e falha de login (sem a senha digitada)', async () => {
    const s = await setup();
    await request(app).post('/auth/login').send({ companySlug: s.slug, email: s.email, password: 'SenhaErrada999' });
    const failed = await get(s.accessToken, '/audit-logs?action=LOGIN_FAILED');
    expect(failed.body.total).toBe(1);
    expect(failed.body.data[0].details).toEqual({ reason: 'wrong_credentials' });
    expect(JSON.stringify(failed.body)).not.toContain('SenhaErrada999');
    expect((await get(s.accessToken, '/audit-logs?action=USER_LOGIN')).body.total).toBeGreaterThan(0);
  });

  it('só administrador acessa; empresa vê só a própria trilha; sem rotas de escrita', async () => {
    const a = await setup();
    const b = await setup();
    expect((await get(a.proToken, '/audit-logs')).status).toBe(403);
    expect((await get(a.client.accessToken, '/audit-logs')).status).toBe(403);
    expect((await request(app).get('/audit-logs')).status).toBe(401);

    const ofA = await get(a.accessToken, '/audit-logs?pageSize=100');
    const companyOfLogs = await prisma.auditLog.findMany({ where: { id: { in: ofA.body.data.map((l) => l.id) } }, select: { companyId: true } });
    expect(companyOfLogs.every((l) => l.companyId === a.company.id)).toBe(true);
    expect(b.company.id).not.toBe(a.company.id);

    expect((await post(a.accessToken, '/audit-logs', {})).status).toBe(404);
    expect((await request(app).delete('/audit-logs').set(auth(a.accessToken))).status).toBe(404);
    expect((await request(app).patch('/audit-logs/x').set(auth(a.accessToken)).send({})).status).toBe(404);
  });
});
