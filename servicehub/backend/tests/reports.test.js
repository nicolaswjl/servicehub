import { describe, it, expect, afterAll } from 'vitest';
import { cleanupTestData } from './helpers.js';
import { request, app, prisma, auth, setup, createClient } from './bookingHelpers.js';

// Testes de integração: precisam do PostgreSQL com as migrations aplicadas.
afterAll(async () => {
  await cleanupTestData();
  await prisma.$disconnect();
});

const get = (token, path) => request(app).get(path).set(auth(token));
const daysAgo = (n, hour = 15) => new Date(new Date(Date.now() - n * 86400000).setUTCHours(hour, 0, 0, 0));
const iso = (n) => encodeURIComponent(new Date(Date.now() - n * 86400000).toISOString());

// Cenário com números exatos (direto no banco):
//  Agendamentos no período: 2 concluídos (50 + 80), 1 cancelado, 1 faltou, 1 agendado (futuro próximo, fora do período)
//  Pagamento do concluído de 50: recebido 50 (PIX); o de 80: recebido 30 (dinheiro), estorno 10
//  Despesa 40,50 ("Material") e uma anulada
async function seed(s, { clientName = 'Cliente Teste' } = {}) {
  if (clientName !== 'Cliente Teste') await prisma.client.update({ where: { id: s.clientId }, data: { name: clientName } });
  const mk = (days, status, price) =>
    prisma.appointment.create({
      data: {
        companyId: s.company.id,
        clientId: s.clientId,
        professionalId: s.professionalId,
        serviceId: s.serviceId,
        startsAt: daysAgo(days),
        endsAt: new Date(daysAgo(days).getTime() + 30 * 60000),
        status,
        price,
        durationMinutes: 30,
        ...(status === 'COMPLETED' ? { startedAt: daysAgo(days), completedAt: new Date(daysAgo(days).getTime() + 30 * 60000) } : {}),
      },
    });
  const a1 = await mk(2, 'COMPLETED', '50.00');
  const a2 = await mk(3, 'COMPLETED', '80.00');
  await mk(4, 'CANCELLED', '50.00');
  await mk(5, 'NO_SHOW', '50.00');

  const pay = (a, due, paid, status) =>
    prisma.payment.create({ data: { companyId: s.company.id, appointmentId: a.id, clientId: s.clientId, amountDue: due, paidAmount: paid, status } });
  const entry = (p, type, amount, method, days) =>
    prisma.paymentEntry.create({ data: { companyId: s.company.id, paymentId: p.id, type, amount, method, occurredAt: daysAgo(days), createdById: s.admin.id } });
  const p1 = await pay(a1, '50.00', '50.00', 'PAID');
  const p2 = await pay(a2, '80.00', '20.00', 'PARTIAL');
  await entry(p1, 'RECEIPT', '50.00', 'PIX', 2);
  await entry(p2, 'RECEIPT', '30.00', 'CASH', 3);
  await entry(p2, 'REFUND', '10.00', 'CASH', 1);

  const exp = (description, amount, extra = {}) =>
    prisma.expense.create({ data: { companyId: s.company.id, description, category: 'Material', amount, incurredAt: daysAgo(2), createdById: s.admin.id, ...extra } });
  await exp('Produtos', '40.50');
  await exp('Lançada errado', '999.00', { voidedAt: new Date(), voidReason: 'Erro' });
}

describe('dashboard', () => {
  it('calcula indicadores, finanças, rankings e séries diárias do período', async () => {
    const s = await setup();
    await seed(s);
    const res = await get(s.accessToken, '/dashboard');
    expect(res.status).toBe(200);
    const d = res.body;

    expect(d.appointments.total).toBe(4);
    expect(d.appointments.byStatus).toMatchObject({ COMPLETED: 2, CANCELLED: 1, NO_SHOW: 1, SCHEDULED: 0 });
    expect(d.appointments.attendanceRate).toBe(66.7); // 2 / (2 + 1)
    expect(d.appointments.cancellationRate).toBe(25);
    expect(d.appointments.noShowRate).toBe(25);
    expect(d.appointments.completedValue).toBe('130.00');
    expect(d.newClients).toBe(1); // o cliente criado pelo setup (hoje)

    expect(d.finance).toMatchObject({ receipts: '80.00', refunds: '10.00', revenue: '70.00', expenses: '40.50', estimatedProfit: '29.50', receivable: '60.00' });

    expect(d.topServices).toEqual([expect.objectContaining({ name: 'Corte', completed: 2, value: '130.00' })]);
    expect(d.topProfessionals).toEqual([expect.objectContaining({ name: 'Profissional Teste', completed: 2, value: '130.00' })]);

    // a soma da série diária bate com o total do período
    const net = d.revenueByDay.reduce((sum, r) => sum + Math.round(Number(r.net) * 100), 0);
    expect(net).toBe(7000);
    expect(d.revenueByDay.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date))).toBe(true);
    expect(d.appointmentsByDay.reduce((sum, r) => sum + r.total, 0)).toBe(4);
    expect(d.appointmentsByDay.reduce((sum, r) => sum + r.completed, 0)).toBe(2);
  });

  it('empresa vazia devolve zeros e taxas nulas', async () => {
    const s = await setup();
    const d = (await get(s.accessToken, '/dashboard')).body;
    expect(d.appointments).toMatchObject({ total: 0, attendanceRate: null, cancellationRate: null, completedValue: '0.00' });
    expect(d.topServices).toEqual([]);
    expect(d.revenueByDay).toEqual([]);
    expect(d.finance.revenue).toBe('0.00');
  });

  it('não mistura dados de outra empresa', async () => {
    const a = await setup();
    const b = await setup();
    await seed(b);
    const d = (await get(a.accessToken, '/dashboard')).body;
    expect(d.appointments.total).toBe(0);
    expect(d.finance.receipts).toBe('0.00');
    expect(d.topProfessionals).toEqual([]);
  });

  it('respeita o período e valida datas', async () => {
    const s = await setup();
    await seed(s);
    const around = (days) => [encodeURIComponent(new Date(daysAgo(days).getTime() - 3600000).toISOString()), encodeURIComponent(new Date(daysAgo(days).getTime() + 3600000).toISOString())];
    const [f, t] = around(2); // janela de 2h em volta do concluído de 2 dias atrás
    const narrow = await get(s.accessToken, `/dashboard?from=${f}&to=${t}`);
    expect(narrow.body.appointments.total).toBe(1); // só o de 2 dias atrás
    expect((await get(s.accessToken, `/dashboard?from=${iso(0)}&to=${iso(5)}`)).status).toBe(400);
    expect((await get(s.accessToken, `/dashboard?from=${iso(500)}`)).status).toBe(400);
    expect((await get(s.accessToken, '/dashboard?from=ontem')).status).toBe(400);
  });

  it('só administrador acessa (profissional e cliente 403; sem login 401)', async () => {
    const s = await setup();
    expect((await get(s.proToken, '/dashboard')).status).toBe(403);
    expect((await get(s.client.accessToken, '/dashboard')).status).toBe(403);
    expect((await request(app).get('/dashboard')).status).toBe(401);
  });
});

describe('relatórios', () => {
  it('agendamentos em JSON: filtros e total dos concluídos', async () => {
    const s = await setup();
    await seed(s);
    const all = await get(s.accessToken, '/reports/appointments');
    expect(all.status).toBe(200);
    expect(all.body.totals).toEqual({ count: 4, completedValue: '130.00' });
    expect(all.body.data[0]).toMatchObject({ client: 'Cliente Teste', professional: 'Profissional Teste', service: 'Corte' });
    const dates = all.body.data.map((r) => r.startsAt);
    expect([...dates].sort()).toEqual(dates); // ordem cronológica

    expect((await get(s.accessToken, '/reports/appointments?status=COMPLETED')).body.totals.count).toBe(2);
    expect((await get(s.accessToken, `/reports/appointments?professionalId=${s.professionalId}`)).body.totals.count).toBe(4);
    expect((await get(s.accessToken, `/reports/appointments?clientId=${s.clientId}&serviceId=${s.serviceId}`)).body.totals.count).toBe(4);
    expect((await get(s.accessToken, '/reports/appointments?status=XYZ')).status).toBe(400);
    expect((await get(s.accessToken, '/reports/appointments?professionalId=1')).status).toBe(400);
    expect((await get(s.accessToken, '/reports/appointments?format=xml')).status).toBe(400);
  });

  it('agendamentos em CSV: cabeçalhos HTTP, BOM, separador ";" e valores com vírgula', async () => {
    const s = await setup();
    await seed(s);
    const res = await get(s.accessToken, '/reports/appointments?format=csv&status=COMPLETED');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toBe('attachment; filename="agendamentos.csv"');
    expect(res.headers['cache-control']).toBe('no-store');
    const text = res.text;
    expect(text.startsWith('﻿Data e hora;Cliente;Profissional;Serviço;Status;Duração (min);Valor (R$)\r\n')).toBe(true);
    const lines = text.trim().split('\r\n');
    expect(lines).toHaveLength(3); // cabeçalho + 2 concluídos
    expect(lines[1]).toMatch(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2};Cliente Teste;Profissional Teste;Corte;Concluído;30;(80|50),00$/);
  });

  it('CSV neutraliza fórmulas em nomes digitados pelo usuário', async () => {
    const s = await setup();
    await seed(s, { clientName: '=HYPERLINK("http://x")' });
    const text = (await get(s.accessToken, '/reports/appointments?format=csv')).text;
    expect(text).not.toMatch(/;=HYPERLINK/);
    expect(text).toContain(`;"'=HYPERLINK(""http://x"")";`);
  });

  it('pagamentos: JSON, CSV com estorno negativo e filtros', async () => {
    const s = await setup();
    await seed(s);
    const json = await get(s.accessToken, '/reports/payments');
    expect(json.body.totals).toEqual({ count: 3, net: '70.00' });
    expect((await get(s.accessToken, '/reports/payments?type=REFUND')).body.totals.count).toBe(1);
    expect((await get(s.accessToken, '/reports/payments?method=PIX')).body.totals.count).toBe(1);
    expect((await get(s.accessToken, '/reports/payments?method=FIADO')).status).toBe(400);

    const csv = (await get(s.accessToken, '/reports/payments?format=csv')).text;
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toBe('﻿Data e hora;Cliente;Serviço;Tipo;Forma de pagamento;Valor (R$)');
    expect(lines).toHaveLength(4);
    expect(lines.some((l) => l.endsWith(';Estorno;Dinheiro;-10,00'))).toBe(true);
    expect(lines.some((l) => l.endsWith(';Recebimento;Pix;50,00'))).toBe(true);
  });

  it('despesas: ignora anuladas e filtra por categoria', async () => {
    const s = await setup();
    await seed(s);
    const json = await get(s.accessToken, '/reports/expenses');
    expect(json.body.totals).toEqual({ count: 1, total: '40.50' });
    expect((await get(s.accessToken, '/reports/expenses?category=material')).body.totals.count).toBe(1);
    expect((await get(s.accessToken, '/reports/expenses?category=outra')).body.totals.count).toBe(0);
    const csv = (await get(s.accessToken, '/reports/expenses?format=csv')).text;
    expect(csv).toContain(';Produtos;Material;;40,50');
    expect(csv).not.toContain('999');
  });

  it('período inválido ou longo demais é recusado (400); sem dados devolve só o cabeçalho', async () => {
    const s = await setup();
    expect((await get(s.accessToken, `/reports/payments?from=${iso(0)}&to=${iso(5)}`)).status).toBe(400);
    expect((await get(s.accessToken, `/reports/payments?from=${iso(900)}`)).status).toBe(400);
    const empty = await get(s.accessToken, '/reports/expenses?format=csv');
    expect(empty.status).toBe(200);
    expect(empty.text.trim().split('\r\n')).toHaveLength(1);
  });

  it('isolamento e permissões', async () => {
    const a = await setup();
    const b = await setup();
    await seed(b);
    for (const path of ['appointments', 'payments', 'expenses']) {
      expect((await get(a.accessToken, `/reports/${path}`)).body.totals.count, path).toBe(0);
      expect((await get(a.proToken, `/reports/${path}`)).status, path).toBe(403);
      expect((await get(a.client.accessToken, `/reports/${path}?format=csv`)).status, path).toBe(403);
      expect((await request(app).get(`/reports/${path}`)).status, path).toBe(401);
    }
    // filtrar por id de outra empresa não vaza nada
    expect((await get(a.accessToken, `/reports/appointments?professionalId=${b.professionalId}`)).body.totals.count).toBe(0);
    const other = await createClient(a.slug);
    expect((await get(other.accessToken, '/reports/payments')).status).toBe(403);
  });
});
