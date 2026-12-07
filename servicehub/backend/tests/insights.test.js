import { describe, it, expect, afterAll } from 'vitest';
import { cleanupTestData } from './helpers.js';
import { request, app, prisma, auth, at, futureDate, setup, bookAndConfirm, shiftTo, createClient } from './bookingHelpers.js';

// Testes de integração dos endpoints da Etapa 12 (resumos, séries e histórico unificado).
// Precisam do PostgreSQL com as migrations aplicadas.
afterAll(async () => {
  await cleanupTestData();
  await prisma.$disconnect();
});

const get = (token, path) => request(app).get(path).set(auth(token));
const post = (token, path, body) => request(app).post(path).set(auth(token)).send(body ?? {});
const days = (n) => new Date(Date.now() + n * 86400000).toISOString();

// Conclui um atendimento (R$ 50) pela API, como nos outros testes. Com past=true, depois de concluído o horário
// vai para 1 hora atrás (direto no banco), para valer como "último agendamento" (que já aconteceu).
async function completed(s, hhmm = '09:00', { past = false } = {}) {
  const id = await bookAndConfirm(s, at(futureDate(), hhmm));
  await shiftTo(id, 5);
  await post(s.proToken, `/appointments/${id}/start`);
  const done = await post(s.proToken, `/appointments/${id}/complete`);
  expect(done.status).toBe(200);
  if (past) await shiftTo(id, -60);
  return id;
}

describe('GET /professionals/summary e /professionals/specialties', () => {
  it('só o administrador acessa o resumo', async () => {
    const s = await setup();
    expect((await get(s.proToken, '/professionals/summary')).status).toBe(403);
    expect((await get(s.client.accessToken, '/professionals/summary')).status).toBe(403);
    expect((await get(s.accessToken, '/professionals/summary')).status).toBe(200);
  });

  it('traz números reais por profissional e zeros para quem não atendeu', async () => {
    const s = await setup();
    await completed(s);
    await request(app).post('/professionals').set(auth(s.accessToken)).send({ name: 'Sem Atendimento', email: `sem-${Date.now()}@example.com`, password: 'Senha1234' });

    const res = await get(s.accessToken, `/professionals/summary?from=${encodeURIComponent(days(-1))}&to=${encodeURIComponent(days(30))}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    const mine = res.body.data.find((p) => p.professionalId === s.professionalId);
    expect(mine.total).toBe(1);
    expect(mine.completed).toBe(1);
    expect(mine.completedValue).toBe('50.00');
    const other = res.body.data.find((p) => p.professionalId !== s.professionalId);
    expect(other).toMatchObject({ total: 0, completed: 0, completedValue: '0.00', attendanceRate: null });
  });

  it('não mistura dados de outra empresa', async () => {
    const a = await setup();
    const b = await setup();
    await completed(a);
    const res = await get(b.accessToken, `/professionals/summary?from=${encodeURIComponent(days(-1))}&to=${encodeURIComponent(days(30))}`);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].professionalId).toBe(b.professionalId);
    expect(res.body.data[0].total).toBe(0);
  });

  it('filtra por especialidade e lista as especialidades', async () => {
    const s = await setup();
    await request(app).patch(`/professionals/${s.professionalId}`).set(auth(s.accessToken)).send({ specialty: 'Barbeiro' });
    const hit = await get(s.accessToken, '/professionals?specialty=barbeiro');
    expect(hit.body.total).toBe(1);
    const miss = await get(s.accessToken, '/professionals?specialty=Manicure');
    expect(miss.body.total).toBe(0);
    const list = await get(s.client.accessToken, '/professionals/specialties');
    expect(list.status).toBe(200);
    expect(list.body.data).toEqual(['Barbeiro']);
  });
});

describe('clientes: lista com números, filtro e resumo', () => {
  it('a lista traz nº de atendimentos, último e próximo agendamento', async () => {
    const s = await setup();
    await completed(s, '09:00', { past: true });
    const next = await bookAndConfirm(s, at(futureDate(10), '10:00'));
    expect(next).toBeTruthy();

    const res = await get(s.accessToken, '/clients');
    const row = res.body.data.find((c) => c.id === s.clientId);
    expect(row.appointmentsCount).toBe(2);
    expect(row.completedCount).toBe(1);
    expect(row.lastAppointmentAt).toBeTruthy();
    expect(row.nextAppointmentAt).toBeTruthy();
  });

  it('hasAppointments separa quem já agendou de quem nunca agendou', async () => {
    const s = await setup();
    await bookAndConfirm(s, at(futureDate(), '09:00'));
    const other = await createClient(s.slug);
    expect(other.user).toBeTruthy();

    const yes = await get(s.accessToken, '/clients?hasAppointments=true');
    const no = await get(s.accessToken, '/clients?hasAppointments=false');
    expect(yes.body.total).toBe(1);
    expect(no.body.total).toBe(1);
    expect(yes.body.data[0].id).toBe(s.clientId);
  });

  it('GET /clients/summary: só administrador, números corretos e isolamento entre empresas', async () => {
    const s = await setup();
    const o = await setup();
    await bookAndConfirm(s, at(futureDate(), '09:00'));
    await request(app).post('/clients').set(auth(s.accessToken)).send({ name: 'Cliente Sem Agenda' });
    await request(app).patch(`/clients/${s.clientId}`).set(auth(s.accessToken)).send({ active: false });

    expect((await get(s.client.accessToken, '/clients/summary')).status).toBe(403);
    const res = await get(s.accessToken, '/clients/summary');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ total: 2, active: 1, inactive: 1, withAppointments: 1, withoutAppointments: 1 });
    expect(res.body.newClients).toBe(2);

    const other = await get(o.accessToken, '/clients/summary');
    expect(other.body.total).toBe(1);
    expect(other.body.withAppointments).toBe(0);
  });
});

describe('finanças: série, histórico unificado e categorias', () => {
  it('só administrador acessa', async () => {
    const s = await setup();
    for (const path of ['/finance/timeseries', '/finance/movements', '/finance/categories']) {
      expect((await get(s.proToken, path)).status).toBe(403);
      expect((await get(s.client.accessToken, path)).status).toBe(403);
    }
  });

  it('timeseries: soma recebimentos e despesas no dia certo e preenche os dias vazios com zero', async () => {
    const s = await setup();
    await completed(s);
    const payment = (await get(s.accessToken, '/payments')).body.data[0]; // a empresa só tem esse pagamento
    await post(s.accessToken, `/payments/${payment.id}/entries`, { type: 'RECEIPT', amount: 50, method: 'PIX' });
    await post(s.accessToken, '/expenses', { description: 'Material', category: 'Materiais', amount: 20 });

    const from = encodeURIComponent(new Date(Date.now() - 2 * 86400000).toISOString());
    const to = encodeURIComponent(new Date(Date.now() + 86400000).toISOString());
    const res = await get(s.accessToken, `/finance/timeseries?from=${from}&to=${to}&granularity=day`);
    expect(res.status).toBe(200);
    expect(res.body.points.length).toBeGreaterThanOrEqual(3);
    const total = (key) => res.body.points.reduce((sum, p) => sum + Number(p[key]), 0);
    expect(total('received')).toBe(50);
    expect(total('expenses')).toBe(20);
    expect(total('profit')).toBe(30);
    expect(res.body.points.some((p) => p.revenue === '0.00')).toBe(true);

    const monthly = await get(s.accessToken, `/finance/timeseries?from=${from}&to=${to}&granularity=month`);
    expect(monthly.body.points.every((p) => p.date.endsWith('-01'))).toBe(true);
  });

  it('timeseries rejeita período inválido e granularidade desconhecida', async () => {
    const s = await setup();
    expect((await get(s.accessToken, '/finance/timeseries?granularity=year')).status).toBe(400);
    const a = encodeURIComponent(days(1));
    const b = encodeURIComponent(days(-1));
    expect((await get(s.accessToken, `/finance/timeseries?from=${a}&to=${b}`)).status).toBe(400);
  });

  it('movements: junta recebimentos e despesas, filtra por tipo, pagina e ignora despesa anulada', async () => {
    const s = await setup();
    await completed(s);
    const payment = (await get(s.accessToken, '/payments')).body.data[0]; // a empresa só tem esse pagamento
    await post(s.accessToken, `/payments/${payment.id}/entries`, { type: 'RECEIPT', amount: 30, method: 'CASH' });
    const e1 = await post(s.accessToken, '/expenses', { description: 'Aluguel', category: 'Fixas', amount: 10 });
    const e2 = await post(s.accessToken, '/expenses', { description: 'Errada', category: 'Fixas', amount: 99 });
    await post(s.accessToken, `/expenses/${e2.body.expense.id}/void`, { reason: 'lançada por engano' });
    expect(e1.status).toBe(201);

    const all = await get(s.accessToken, '/finance/movements');
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(2);
    expect(all.body.data.map((m) => m.kind).sort()).toEqual(['EXPENSE', 'RECEIPT']);
    expect(all.body.data.find((m) => m.kind === 'RECEIPT')).toMatchObject({ direction: 'IN', amount: '30.00' });

    const onlyExpenses = await get(s.accessToken, '/finance/movements?kind=expenses');
    expect(onlyExpenses.body.data.map((m) => m.description)).toEqual(['Aluguel']);
    const page = await get(s.accessToken, '/finance/movements?pageSize=1&page=2');
    expect(page.body.data).toHaveLength(1);
    expect(page.body.total).toBe(2);
    expect((await get(s.accessToken, '/finance/movements?page=100&pageSize=100')).status).toBe(400);
  });

  it('categories: lista as categorias usadas, mais usadas primeiro, só da própria empresa', async () => {
    const s = await setup();
    const o = await setup();
    await post(s.accessToken, '/expenses', { description: 'a', category: 'Materiais', amount: 1 });
    await post(s.accessToken, '/expenses', { description: 'b', category: 'Materiais', amount: 1 });
    await post(s.accessToken, '/expenses', { description: 'c', category: 'Aluguel', amount: 1 });
    await post(o.accessToken, '/expenses', { description: 'x', category: 'Outra Empresa', amount: 1 });

    const res = await get(s.accessToken, '/finance/categories');
    expect(res.body.data).toEqual([{ category: 'Materiais', count: 2 }, { category: 'Aluguel', count: 1 }]);
  });
});
