import { describe, it, expect, afterAll } from 'vitest';
import { request, app, prisma, cleanupTestData, createCompanyWithAdmin, createClient, PASSWORD } from './helpers.js';
import { addDays, getZonedParts, timeToMinutes, toDateString, zonedTimeToUtc } from '../src/utils/timezone.js';

// Testes de integração: precisam do PostgreSQL com as migrations aplicadas,
// INCLUINDO a restrição appointment_no_overlap (veja o README).
afterAll(async () => {
  await cleanupTestData();
  await prisma.$disconnect();
});

const TZ = 'America/Sao_Paulo';
const auth = (token) => ({ Authorization: `Bearer ${token}` });

// Uma data futura (no fuso da empresa) e um horário dessa data em formato ISO/UTC.
const futureDate = (daysAhead = 7) => addDays(toDateString(getZonedParts(new Date(), TZ)), daysAhead);
const at = (date, hhmm) => zonedTimeToUtc(date, timeToMinutes(hhmm), TZ).toISOString();

let counter = 0;
const uniq = () => `${Date.now()}-${++counter}`;

// Monta uma empresa pronta para agendar: serviço de 30 min (R$ 50), profissional que o executa,
// expediente de todos os dias das 09:00 às 18:00 com almoço das 12:00 às 13:00, e um cliente.
async function setup() {
  const ctx = await createCompanyWithAdmin();
  const svc = await request(app).post('/services').set(auth(ctx.accessToken)).send({ name: 'Corte', price: 50, durationMinutes: 30 });
  const proEmail = `pro-${uniq()}@example.com`;
  const pro = await request(app).post('/professionals').set(auth(ctx.accessToken)).send({ name: 'Profissional Teste', email: proEmail, password: PASSWORD });
  const serviceId = svc.body.service.id;
  const professionalId = pro.body.professional.id;

  await request(app).put(`/professionals/${professionalId}/services`).set(auth(ctx.accessToken)).send({ serviceIds: [serviceId] });
  await request(app)
    .put(`/professionals/${professionalId}/working-hours`)
    .set(auth(ctx.accessToken))
    .send({ days: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '09:00', end: '18:00', breakStart: '12:00', breakEnd: '13:00' })) });

  const proLogin = await request(app).post('/auth/login').send({ companySlug: ctx.slug, email: proEmail, password: PASSWORD });
  const client = await createClient(ctx.slug);
  return { ...ctx, serviceId, professionalId, proEmail, proToken: proLogin.body.accessToken, client };
}

const book = (token, s, startsAt, extra = {}) =>
  request(app).post('/appointments').set(auth(token)).send({ serviceId: s.serviceId, professionalId: s.professionalId, startsAt, ...extra });

describe('horários de trabalho', () => {
  it('administrador define e consulta o expediente', async () => {
    const s = await setup();
    const res = await request(app).get(`/professionals/${s.professionalId}/working-hours`).set(auth(s.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.days).toHaveLength(7);
    expect(res.body.days[1]).toEqual({ weekday: 1, start: '09:00', end: '18:00', breakStart: '12:00', breakEnd: '13:00' });

    const sem = await request(app)
      .put(`/professionals/${s.professionalId}/working-hours`)
      .set(auth(s.accessToken))
      .send({ days: [{ weekday: 1, start: '08:00', end: '12:00' }] });
    expect(sem.body.days).toEqual([{ weekday: 1, start: '08:00', end: '12:00', breakStart: null, breakEnd: null }]);
  });

  it('valida horários inválidos (400)', async () => {
    const s = await setup();
    const put = (days) => request(app).put(`/professionals/${s.professionalId}/working-hours`).set(auth(s.accessToken)).send({ days });
    expect((await put([{ weekday: 1, start: '18:00', end: '09:00' }])).status).toBe(400);
    expect((await put([{ weekday: 1, start: '9:00', end: '18:00' }])).status).toBe(400);
    expect((await put([{ weekday: 1, start: '09:00', end: '18:00', breakStart: '12:00' }])).status).toBe(400);
    expect((await put([{ weekday: 1, start: '09:00', end: '18:00', breakStart: '08:00', breakEnd: '10:00' }])).status).toBe(400);
    expect((await put([{ weekday: 7, start: '09:00', end: '18:00' }])).status).toBe(400);
    expect((await put([{ weekday: 1, start: '09:00', end: '12:00' }, { weekday: 1, start: '13:00', end: '18:00' }])).status).toBe(400);
  });

  it('permissões: cliente 403; profissional vê só o próprio; outra empresa 404', async () => {
    const s = await setup();
    const other = await setup();
    expect((await request(app).get(`/professionals/${s.professionalId}/working-hours`).set(auth(s.client.accessToken))).status).toBe(403);
    expect((await request(app).get(`/professionals/${s.professionalId}/working-hours`).set(auth(s.proToken))).status).toBe(200);
    expect((await request(app).get(`/professionals/${other.professionalId}/working-hours`).set(auth(s.proToken))).status).toBe(404);
    expect((await request(app).put(`/professionals/${s.professionalId}/working-hours`).set(auth(s.proToken)).send({ days: [] })).status).toBe(403);
    expect((await request(app).get(`/professionals/${s.professionalId}/working-hours`).set(auth(other.accessToken))).status).toBe(404);
  });
});

describe('disponibilidade', () => {
  it('lista os horários livres respeitando expediente e almoço', async () => {
    const s = await setup();
    const date = futureDate();
    const res = await request(app).get(`/availability?serviceId=${s.serviceId}&professionalId=${s.professionalId}&date=${date}`).set(auth(s.client.accessToken));
    expect(res.status).toBe(200);
    const times = res.body.slots.map((x) => x.time);
    expect(res.body.timezone).toBe(TZ);
    expect(times).toHaveLength(30);
    expect(times[0]).toBe('09:00');
    expect(times[times.length - 1]).toBe('17:30');
    expect(times).toContain('11:30');
    for (const t of ['11:45', '12:00', '12:30', '12:45']) expect(times).not.toContain(t);
    expect(times).toContain('13:00');
    expect(res.body.slots[0].startsAt).toBe(at(date, '09:00'));
  });

  it('remove horários ocupados por agendamentos e por bloqueios', async () => {
    const s = await setup();
    const date = futureDate();
    expect((await book(s.client.accessToken, s, at(date, '10:00'))).status).toBe(201);
    await request(app)
      .post(`/professionals/${s.professionalId}/blocked-times`)
      .set(auth(s.accessToken))
      .send({ startsAt: at(date, '14:00'), endsAt: at(date, '15:00'), reason: 'Folga' });

    const res = await request(app).get(`/availability?serviceId=${s.serviceId}&professionalId=${s.professionalId}&date=${date}`).set(auth(s.client.accessToken));
    const times = res.body.slots.map((x) => x.time);
    for (const t of ['09:45', '10:00', '10:15', '13:45', '14:00', '14:15', '14:30', '14:45']) expect(times).not.toContain(t);
    for (const t of ['09:30', '10:30', '13:30', '15:00']) expect(times).toContain(t);
  });

  it('cancelar libera o horário de volta', async () => {
    const s = await setup();
    const date = futureDate();
    const created = await book(s.client.accessToken, s, at(date, '10:00'));
    await request(app).post(`/appointments/${created.body.appointment.id}/cancel`).set(auth(s.client.accessToken)).send({});
    const res = await request(app).get(`/availability?serviceId=${s.serviceId}&professionalId=${s.professionalId}&date=${date}`).set(auth(s.client.accessToken));
    expect(res.body.slots.map((x) => x.time)).toContain('10:00');
  });

  it('dia sem expediente retorna lista vazia; data passada e combinações inválidas retornam 400', async () => {
    const s = await setup();
    await request(app).put(`/professionals/${s.professionalId}/working-hours`).set(auth(s.accessToken)).send({ days: [] });
    const empty = await request(app).get(`/availability?serviceId=${s.serviceId}&professionalId=${s.professionalId}&date=${futureDate()}`).set(auth(s.client.accessToken));
    expect(empty.status).toBe(200);
    expect(empty.body.slots).toEqual([]);

    const past = await request(app).get(`/availability?serviceId=${s.serviceId}&professionalId=${s.professionalId}&date=${futureDate(-2)}`).set(auth(s.client.accessToken));
    expect(past.status).toBe(400);
    const badDate = await request(app).get(`/availability?serviceId=${s.serviceId}&professionalId=${s.professionalId}&date=2026-02-30`).set(auth(s.client.accessToken));
    expect(badDate.status).toBe(400);

    const other = await setup();
    const cross = await request(app).get(`/availability?serviceId=${other.serviceId}&professionalId=${s.professionalId}&date=${futureDate()}`).set(auth(s.client.accessToken));
    expect(cross.status).toBe(400);
    expect((await request(app).get(`/availability?serviceId=${s.serviceId}&professionalId=${s.professionalId}&date=${futureDate()}`)).status).toBe(401);
  });
});

describe('criação de agendamentos', () => {
  it('cliente agenda para si: status Agendado, preço fixado e histórico criado', async () => {
    const s = await setup();
    const date = futureDate();
    const res = await book(s.client.accessToken, s, at(date, '09:00'), { notes: 'Primeira vez' });
    expect(res.status).toBe(201);
    const a = res.body.appointment;
    expect(a.status).toBe('SCHEDULED');
    expect(a.price).toBe('50.00');
    expect(a.durationMinutes).toBe(30);
    expect(a.endsAt).toBe(at(date, '09:30'));
    expect(a.client.name).toBe('Cliente Teste');
    expect(a.notes).toBe('Primeira vez');

    // Mudar o preço do serviço depois não altera o agendamento já feito.
    await request(app).patch(`/services/${s.serviceId}`).set(auth(s.accessToken)).send({ price: 99 });
    const again = await request(app).get(`/appointments/${a.id}`).set(auth(s.client.accessToken));
    expect(again.body.appointment.price).toBe('50.00');
    expect(again.body.appointment.history).toHaveLength(1);
    expect(again.body.appointment.history[0].action).toBe('CREATED');
  });

  it('administrador agenda para um cliente; precisa informar clientId válido', async () => {
    const s = await setup();
    const date = futureDate();
    const row = await prisma.client.findUnique({ where: { userId: s.client.user.id } });
    expect((await book(s.accessToken, s, at(date, '09:00'), { clientId: row.id })).status).toBe(201);
    expect((await book(s.accessToken, s, at(date, '10:00'))).status).toBe(400);
    expect((await book(s.accessToken, s, at(date, '10:00'), { clientId: '11111111-1111-4111-8111-111111111111' })).status).toBe(400);

    // Cliente de outra empresa não vale.
    const other = await setup();
    const otherRow = await prisma.client.findUnique({ where: { userId: other.client.user.id } });
    expect((await book(s.accessToken, s, at(date, '10:00'), { clientId: otherRow.id })).status).toBe(400);
  });

  it('cliente não pode informar clientId; profissional não cria agendamento (403)', async () => {
    const s = await setup();
    const row = await prisma.client.findUnique({ where: { userId: s.client.user.id } });
    expect((await book(s.client.accessToken, s, at(futureDate(), '09:00'), { clientId: row.id })).status).toBe(400);
    expect((await book(s.proToken, s, at(futureDate(), '09:00'))).status).toBe(403);
    expect((await request(app).post('/appointments').send({})).status).toBe(401);
  });

  it('rejeita horários inválidos (400): passado, fora do expediente, almoço, desalinhado, estoura a janela', async () => {
    const s = await setup();
    const date = futureDate();
    const past = at(futureDate(-1), '10:00');
    for (const startsAt of [past, at(date, '08:00'), at(date, '12:00'), at(date, '11:45'), at(date, '17:45'), at(date, '18:00'), at(date, '09:07')]) {
      expect((await book(s.client.accessToken, s, startsAt)).status, startsAt).toBe(400);
    }
    // com segundos quebrados
    expect((await book(s.client.accessToken, s, at(date, '09:00').replace(':00.000Z', ':30.000Z'))).status).toBe(400);
    // sem fuso no texto
    expect((await book(s.client.accessToken, s, `${date}T09:00:00`)).status).toBe(400);
  });

  it('rejeita serviço inativo, profissional inativo e profissional que não executa o serviço (400)', async () => {
    const s = await setup();
    const date = futureDate();

    const svc2 = await request(app).post('/services').set(auth(s.accessToken)).send({ name: 'Outro serviço', price: 10, durationMinutes: 15 });
    const notLinked = await request(app).post('/appointments').set(auth(s.client.accessToken)).send({ serviceId: svc2.body.service.id, professionalId: s.professionalId, startsAt: at(date, '09:00') });
    expect(notLinked.status).toBe(400);

    await request(app).patch(`/services/${s.serviceId}`).set(auth(s.accessToken)).send({ active: false });
    expect((await book(s.client.accessToken, s, at(date, '09:00'))).status).toBe(400);
    await request(app).patch(`/services/${s.serviceId}`).set(auth(s.accessToken)).send({ active: true });

    await request(app).patch(`/professionals/${s.professionalId}`).set(auth(s.accessToken)).send({ active: false });
    expect((await book(s.client.accessToken, s, at(date, '09:00'))).status).toBe(400);
  });

  it('empresa A não agenda com profissional ou serviço da empresa B (400)', async () => {
    const a = await setup();
    const b = await setup();
    const date = futureDate();
    expect((await request(app).post('/appointments').set(auth(a.client.accessToken)).send({ serviceId: a.serviceId, professionalId: b.professionalId, startsAt: at(date, '09:00') })).status).toBe(400);
    expect((await request(app).post('/appointments').set(auth(a.client.accessToken)).send({ serviceId: b.serviceId, professionalId: a.professionalId, startsAt: at(date, '09:00') })).status).toBe(400);
  });
});

describe('conflitos de horário', () => {
  it('mesmo horário, sobreposição parcial e bloqueio retornam 409; encostar é permitido', async () => {
    const s = await setup();
    const date = futureDate();
    expect((await book(s.client.accessToken, s, at(date, '10:00'))).status).toBe(201);
    expect((await book(s.client.accessToken, s, at(date, '10:00'))).status).toBe(409);
    expect((await book(s.client.accessToken, s, at(date, '10:15'))).status).toBe(409);
    expect((await book(s.client.accessToken, s, at(date, '09:45'))).status).toBe(409);
    expect((await book(s.client.accessToken, s, at(date, '10:30'))).status).toBe(201);
    expect((await book(s.client.accessToken, s, at(date, '09:30'))).status).toBe(201);

    await request(app).post(`/professionals/${s.professionalId}/blocked-times`).set(auth(s.accessToken)).send({ startsAt: at(date, '15:00'), endsAt: at(date, '16:00') });
    expect((await book(s.client.accessToken, s, at(date, '15:30'))).status).toBe(409);
    expect((await book(s.client.accessToken, s, at(date, '14:45'))).status).toBe(409);
    expect((await book(s.client.accessToken, s, at(date, '14:30'))).status).toBe(201);
  });

  it('cancelar libera o horário para outro cliente', async () => {
    const s = await setup();
    const date = futureDate();
    const first = await book(s.client.accessToken, s, at(date, '11:00'));
    expect((await book(s.client.accessToken, s, at(date, '11:00'))).status).toBe(409);
    await request(app).post(`/appointments/${first.body.appointment.id}/cancel`).set(auth(s.accessToken)).send({});
    const other = await createClient(s.slug);
    expect((await book(other.accessToken, s, at(date, '11:00'))).status).toBe(201);
  });

  it('CONCORRÊNCIA: várias requisições simultâneas para o mesmo horário geram exatamente 1 reserva', async () => {
    const s = await setup();
    const date = futureDate();
    const clients = await Promise.all([createClient(s.slug), createClient(s.slug), createClient(s.slug), createClient(s.slug), createClient(s.slug)]);
    const results = await Promise.all(clients.map((c) => book(c.accessToken, s, at(date, '16:00'))));

    const statuses = results.map((r) => r.status).sort();
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
    const count = await prisma.appointment.count({ where: { companyId: s.company.id, professionalId: s.professionalId, startsAt: new Date(at(date, '16:00')) } });
    expect(count).toBe(1);
  });

  it('CONCORRÊNCIA: horários sobrepostos simultâneos (16:00 e 16:15) também não passam os dois', async () => {
    const s = await setup();
    const date = futureDate();
    const [c1, c2] = await Promise.all([createClient(s.slug), createClient(s.slug)]);
    const results = await Promise.all([book(c1.accessToken, s, at(date, '16:00')), book(c2.accessToken, s, at(date, '16:15'))]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  });

  it('o banco recusa sobreposição mesmo sem passar pela API (restrição appointment_no_overlap)', async () => {
    const s = await setup();
    const date = futureDate();
    const first = await book(s.client.accessToken, s, at(date, '10:00'));
    expect(first.status).toBe(201);
    const row = await prisma.client.findUnique({ where: { userId: s.client.user.id } });

    const insertOverlap = () =>
      prisma.appointment.create({
        data: {
          companyId: s.company.id,
          clientId: row.id,
          professionalId: s.professionalId,
          serviceId: s.serviceId,
          startsAt: new Date(at(date, '10:15')),
          endsAt: new Date(at(date, '10:45')),
          price: '50.00',
          durationMinutes: 30,
        },
      });
    await expect(insertOverlap()).rejects.toThrow();

    // Cancelado não conta: depois de cancelar, a mesma inserção funciona.
    await request(app).post(`/appointments/${first.body.appointment.id}/cancel`).set(auth(s.accessToken)).send({});
    await expect(insertOverlap()).resolves.toBeTruthy();
  });
});

describe('confirmação', () => {
  it('o profissional do agendamento confirma; histórico e auditoria são gravados', async () => {
    const s = await setup();
    const created = await book(s.client.accessToken, s, at(futureDate(), '09:00'));
    const id = created.body.appointment.id;

    const res = await request(app).post(`/appointments/${id}/confirm`).set(auth(s.proToken));
    expect(res.status).toBe(200);
    expect(res.body.appointment.status).toBe('CONFIRMED');

    const detail = await request(app).get(`/appointments/${id}`).set(auth(s.accessToken));
    expect(detail.body.appointment.history.map((h) => h.action)).toEqual(['CREATED', 'CONFIRMED']);
    expect(detail.body.appointment.history[1].fromStatus).toBe('SCHEDULED');
    expect(detail.body.appointment.history[1].actor.role).toBe('PROFESSIONAL');
    const log = await prisma.auditLog.findFirst({ where: { companyId: s.company.id, action: 'APPOINTMENT_CONFIRMED', entityId: id } });
    expect(log).not.toBeNull();
  });

  it('cliente não confirma (403); não confirma duas vezes (409); outro profissional não enxerga (404)', async () => {
    const s = await setup();
    const id = (await book(s.client.accessToken, s, at(futureDate(), '09:00'))).body.appointment.id;

    expect((await request(app).post(`/appointments/${id}/confirm`).set(auth(s.client.accessToken))).status).toBe(403);
    expect((await request(app).post(`/appointments/${id}/confirm`).set(auth(s.accessToken))).status).toBe(200);
    expect((await request(app).post(`/appointments/${id}/confirm`).set(auth(s.accessToken))).status).toBe(409);

    const stranger = await request(app).post('/professionals').set(auth(s.accessToken)).send({ name: 'Outro Profissional', email: `outro-${uniq()}@example.com`, password: PASSWORD });
    const login = await request(app).post('/auth/login').send({ companySlug: s.slug, email: stranger.body.professional.email, password: PASSWORD });
    expect((await request(app).post(`/appointments/${id}/confirm`).set(auth(login.body.accessToken))).status).toBe(404);
  });
});

describe('cancelamento', () => {
  it('cliente cancela o próprio agendamento com a antecedência padrão e informa o motivo', async () => {
    const s = await setup();
    const id = (await book(s.client.accessToken, s, at(futureDate(), '09:00'))).body.appointment.id;
    const res = await request(app).post(`/appointments/${id}/cancel`).set(auth(s.client.accessToken)).send({ reason: 'Imprevisto' });
    expect(res.status).toBe(200);
    expect(res.body.appointment.status).toBe('CANCELLED');
    expect(res.body.appointment.cancelReason).toBe('Imprevisto');
    expect((await request(app).post(`/appointments/${id}/cancel`).set(auth(s.client.accessToken)).send({})).status).toBe(409);
    expect((await request(app).post(`/appointments/${id}/confirm`).set(auth(s.accessToken))).status).toBe(409);
  });

  it('regra de antecedência: cliente é barrado dentro do prazo, administrador e profissional não', async () => {
    const s = await setup();
    // 720 h = 30 dias: qualquer agendamento marcado nos próximos dias já está "dentro do prazo".
    expect((await request(app).patch('/company').set(auth(s.accessToken)).send({ cancellationHoursBefore: 720 })).status).toBe(200);

    const a = (await book(s.client.accessToken, s, at(futureDate(), '09:00'))).body.appointment.id;
    const b = (await book(s.client.accessToken, s, at(futureDate(), '10:00'))).body.appointment.id;
    const c = (await book(s.client.accessToken, s, at(futureDate(), '11:00'))).body.appointment.id;

    expect((await request(app).post(`/appointments/${a}/cancel`).set(auth(s.client.accessToken)).send({})).status).toBe(409);
    expect((await request(app).post(`/appointments/${a}/reschedule`).set(auth(s.client.accessToken)).send({ startsAt: at(futureDate(), '14:00') })).status).toBe(409);
    expect((await request(app).post(`/appointments/${a}/cancel`).set(auth(s.accessToken)).send({})).status).toBe(200);
    expect((await request(app).post(`/appointments/${b}/cancel`).set(auth(s.proToken)).send({})).status).toBe(200);

    // Voltando para 0 h, o cliente consegue.
    await request(app).patch('/company').set(auth(s.accessToken)).send({ cancellationHoursBefore: 0 });
    expect((await request(app).post(`/appointments/${c}/cancel`).set(auth(s.client.accessToken)).send({})).status).toBe(200);
  });

  it('outro cliente não cancela agendamento alheio (404)', async () => {
    const s = await setup();
    const id = (await book(s.client.accessToken, s, at(futureDate(), '09:00'))).body.appointment.id;
    const other = await createClient(s.slug);
    expect((await request(app).post(`/appointments/${id}/cancel`).set(auth(other.accessToken)).send({})).status).toBe(404);
    expect((await prisma.appointment.findUnique({ where: { id } })).status).toBe('SCHEDULED');
  });
});

describe('remarcação', () => {
  it('cliente remarca: novo horário, volta para Agendado, preço mantido e histórico registrado', async () => {
    const s = await setup();
    const date = futureDate();
    const id = (await book(s.client.accessToken, s, at(date, '09:00'))).body.appointment.id;
    await request(app).post(`/appointments/${id}/confirm`).set(auth(s.proToken));

    const res = await request(app).post(`/appointments/${id}/reschedule`).set(auth(s.client.accessToken)).send({ startsAt: at(date, '15:00') });
    expect(res.status).toBe(200);
    expect(res.body.appointment.startsAt).toBe(at(date, '15:00'));
    expect(res.body.appointment.endsAt).toBe(at(date, '15:30'));
    expect(res.body.appointment.status).toBe('SCHEDULED');
    expect(res.body.appointment.price).toBe('50.00');

    const detail = await request(app).get(`/appointments/${id}`).set(auth(s.client.accessToken));
    expect(detail.body.appointment.history.map((h) => h.action)).toEqual(['CREATED', 'CONFIRMED', 'RESCHEDULED']);

    // O horário antigo ficou livre, o novo ficou ocupado.
    expect((await book(s.client.accessToken, s, at(date, '09:00'))).status).toBe(201);
    expect((await book(s.client.accessToken, s, at(date, '15:00'))).status).toBe(409);
  });

  it('remarcar para horário ocupado, bloqueado ou inválido falha; mesmo horário é recusado', async () => {
    const s = await setup();
    const date = futureDate();
    await book(s.client.accessToken, s, at(date, '10:00'));
    const id = (await book(s.client.accessToken, s, at(date, '11:00'))).body.appointment.id;
    const resched = (startsAt) => request(app).post(`/appointments/${id}/reschedule`).set(auth(s.client.accessToken)).send({ startsAt });

    expect((await resched(at(date, '10:15'))).status).toBe(409);
    expect((await resched(at(date, '08:00'))).status).toBe(400);
    expect((await resched(at(futureDate(-1), '10:00'))).status).toBe(400);
    expect((await resched(at(date, '11:00'))).status).toBe(400);
    // Sobrepor o próprio horário atual (deslocando 15 min) é permitido: ele não conflita consigo mesmo.
    expect((await resched(at(date, '11:15'))).status).toBe(200);
  });

  it('administrador remarca e pode trocar de profissional; profissional não remarca (403); cancelado não remarca (409)', async () => {
    const s = await setup();
    const date = futureDate();
    const id = (await book(s.client.accessToken, s, at(date, '09:00'))).body.appointment.id;

    // segundo profissional que executa o mesmo serviço
    const email = `seg-${uniq()}@example.com`;
    const pro2 = await request(app).post('/professionals').set(auth(s.accessToken)).send({ name: 'Segundo', email, password: PASSWORD });
    const p2 = pro2.body.professional.id;
    await request(app).put(`/professionals/${p2}/services`).set(auth(s.accessToken)).send({ serviceIds: [s.serviceId] });
    await request(app).put(`/professionals/${p2}/working-hours`).set(auth(s.accessToken)).send({ days: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '09:00', end: '18:00' })) });

    expect((await request(app).post(`/appointments/${id}/reschedule`).set(auth(s.proToken)).send({ startsAt: at(date, '10:00') })).status).toBe(403);

    const moved = await request(app).post(`/appointments/${id}/reschedule`).set(auth(s.accessToken)).send({ startsAt: at(date, '12:00'), professionalId: p2 });
    expect(moved.status).toBe(200);
    expect(moved.body.appointment.professional.id).toBe(p2);
    expect(moved.body.appointment.startsAt).toBe(at(date, '12:00')); // o segundo profissional não tem almoço

    // profissional que não executa o serviço
    const pro3 = await request(app).post('/professionals').set(auth(s.accessToken)).send({ name: 'Terceiro', email: `ter-${uniq()}@example.com`, password: PASSWORD });
    expect((await request(app).post(`/appointments/${id}/reschedule`).set(auth(s.accessToken)).send({ startsAt: at(date, '13:00'), professionalId: pro3.body.professional.id })).status).toBe(400);

    await request(app).post(`/appointments/${id}/cancel`).set(auth(s.accessToken)).send({});
    expect((await request(app).post(`/appointments/${id}/reschedule`).set(auth(s.accessToken)).send({ startsAt: at(date, '13:00') })).status).toBe(409);
  });

  it('CONCORRÊNCIA: duas remarcações para o mesmo horário livre geram só uma', async () => {
    const s = await setup();
    const date = futureDate();
    const a = (await book(s.client.accessToken, s, at(date, '09:00'))).body.appointment.id;
    const b = (await book(s.client.accessToken, s, at(date, '10:00'))).body.appointment.id;
    const results = await Promise.all([
      request(app).post(`/appointments/${a}/reschedule`).set(auth(s.client.accessToken)).send({ startsAt: at(date, '16:00') }),
      request(app).post(`/appointments/${b}/reschedule`).set(auth(s.client.accessToken)).send({ startsAt: at(date, '16:00') }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });
});

describe('visibilidade e isolamento', () => {
  it('cada perfil vê só o que lhe pertence; filtros e paginação funcionam', async () => {
    const s = await setup();
    const date = futureDate();
    const other = await createClient(s.slug);
    await book(s.client.accessToken, s, at(date, '09:00'));
    await book(s.client.accessToken, s, at(date, '10:00'));
    const third = (await book(other.accessToken, s, at(date, '11:00'))).body.appointment.id;
    await request(app).post(`/appointments/${third}/cancel`).set(auth(other.accessToken)).send({});

    const mine = await request(app).get('/appointments').set(auth(s.client.accessToken));
    expect(mine.body.total).toBe(2);
    expect(mine.body.data.every((a) => a.clientId === mine.body.data[0].clientId)).toBe(true);
    expect((await request(app).get('/appointments').set(auth(other.accessToken))).body.total).toBe(1);
    expect((await request(app).get('/appointments').set(auth(s.proToken))).body.total).toBe(3);
    expect((await request(app).get('/appointments').set(auth(s.accessToken))).body.total).toBe(3);

    // Cliente não consegue "furar" o escopo usando o filtro clientId.
    const sneaky = await request(app).get(`/appointments?clientId=${third ? (await prisma.appointment.findUnique({ where: { id: third } })).clientId : ''}`).set(auth(s.client.accessToken));
    expect(sneaky.body.total).toBe(2);

    const cancelled = await request(app).get('/appointments?status=CANCELLED').set(auth(s.accessToken));
    expect(cancelled.body.total).toBe(1);

    const range = await request(app).get(`/appointments?from=${encodeURIComponent(at(date, '09:30'))}&to=${encodeURIComponent(at(date, '10:30'))}`).set(auth(s.accessToken));
    expect(range.body.data.map((a) => a.startsAt)).toEqual([at(date, '10:00')]);

    const p1 = await request(app).get('/appointments?pageSize=2&order=desc').set(auth(s.accessToken));
    expect(p1.body.data).toHaveLength(2);
    expect(p1.body.data[0].startsAt > p1.body.data[1].startsAt).toBe(true);
    expect((await request(app).get('/appointments?page=2&pageSize=2').set(auth(s.accessToken))).body.data).toHaveLength(1);
    expect((await request(app).get('/appointments?pageSize=1000').set(auth(s.accessToken))).status).toBe(400);
    expect((await request(app).get('/appointments?from=ontem').set(auth(s.accessToken))).status).toBe(400);

    // Detalhe: cliente não abre agendamento de outro cliente.
    expect((await request(app).get(`/appointments/${third}`).set(auth(s.client.accessToken))).status).toBe(404);
    expect((await request(app).get(`/appointments/${third}`).set(auth(other.accessToken))).status).toBe(200);
  });

  it('empresa A não vê, não confirma, não cancela e não remarca agendamento da empresa B', async () => {
    const a = await setup();
    const b = await setup();
    const id = (await book(b.client.accessToken, b, at(futureDate(), '09:00'))).body.appointment.id;

    expect((await request(app).get(`/appointments/${id}`).set(auth(a.accessToken))).status).toBe(404);
    expect((await request(app).post(`/appointments/${id}/confirm`).set(auth(a.accessToken))).status).toBe(404);
    expect((await request(app).post(`/appointments/${id}/cancel`).set(auth(a.accessToken)).send({})).status).toBe(404);
    expect((await request(app).post(`/appointments/${id}/reschedule`).set(auth(a.accessToken)).send({ startsAt: at(futureDate(), '14:00') })).status).toBe(404);
    expect((await request(app).get('/appointments').set(auth(a.accessToken))).body.total).toBe(0);
    expect((await prisma.appointment.findUnique({ where: { id } })).status).toBe('SCHEDULED');
  });
});

describe('bloqueios de horário', () => {
  it('administrador cria, lista e remove; conflito com agendamento existente retorna 409', async () => {
    const s = await setup();
    const date = futureDate();
    await book(s.client.accessToken, s, at(date, '10:00'));

    const conflict = await request(app).post(`/professionals/${s.professionalId}/blocked-times`).set(auth(s.accessToken)).send({ startsAt: at(date, '09:00'), endsAt: at(date, '11:00') });
    expect(conflict.status).toBe(409);

    const ok = await request(app).post(`/professionals/${s.professionalId}/blocked-times`).set(auth(s.accessToken)).send({ startsAt: at(date, '14:00'), endsAt: at(date, '16:00'), reason: 'Médico' });
    expect(ok.status).toBe(201);
    const list = await request(app).get(`/professionals/${s.professionalId}/blocked-times`).set(auth(s.proToken));
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0].reason).toBe('Médico');

    expect((await request(app).delete(`/professionals/${s.professionalId}/blocked-times/${ok.body.blockedTime.id}`).set(auth(s.accessToken))).status).toBe(204);
    expect((await request(app).delete(`/professionals/${s.professionalId}/blocked-times/${ok.body.blockedTime.id}`).set(auth(s.accessToken))).status).toBe(404);
    expect((await request(app).get(`/professionals/${s.professionalId}/blocked-times`).set(auth(s.accessToken))).body.data).toHaveLength(0);
  });

  it('valida datas e permissões', async () => {
    const s = await setup();
    const date = futureDate();
    const post = (token, body) => request(app).post(`/professionals/${s.professionalId}/blocked-times`).set(auth(token)).send(body);
    expect((await post(s.accessToken, { startsAt: at(date, '16:00'), endsAt: at(date, '14:00') })).status).toBe(400);
    expect((await post(s.accessToken, { startsAt: at(futureDate(-5), '14:00'), endsAt: at(futureDate(-5), '16:00') })).status).toBe(400);
    expect((await post(s.accessToken, { startsAt: at(date, '14:00'), endsAt: at(addDays(date, 100), '16:00') })).status).toBe(400);
    expect((await post(s.client.accessToken, { startsAt: at(date, '14:00'), endsAt: at(date, '16:00') })).status).toBe(403);
    expect((await post(s.proToken, { startsAt: at(date, '14:00'), endsAt: at(date, '16:00') })).status).toBe(403);

    const other = await setup();
    expect((await post(other.accessToken, { startsAt: at(date, '14:00'), endsAt: at(date, '16:00') })).status).toBe(404);
  });
});

describe('configurações da empresa', () => {
  it('administrador consulta e altera; valores inválidos e outros perfis são barrados', async () => {
    const s = await setup();
    const get = await request(app).get('/company').set(auth(s.accessToken));
    expect(get.body.company.timezone).toBe(TZ);
    expect(get.body.company.cancellationHoursBefore).toBe(2);

    const ok = await request(app).patch('/company').set(auth(s.accessToken)).send({ cancellationHoursBefore: 6, timezone: 'America/Manaus' });
    expect(ok.status).toBe(200);
    expect(ok.body.company.cancellationHoursBefore).toBe(6);
    expect(ok.body.company.timezone).toBe('America/Manaus');

    const patch = (body) => request(app).patch('/company').set(auth(s.accessToken)).send(body);
    expect((await patch({ timezone: 'Marte/Olimpo' })).status).toBe(400);
    expect((await patch({ cancellationHoursBefore: -1 })).status).toBe(400);
    expect((await patch({ cancellationHoursBefore: 1000 })).status).toBe(400);
    expect((await patch({ slug: 'novo' })).status).toBe(400);
    expect((await patch({})).status).toBe(400);
    expect((await request(app).get('/company').set(auth(s.client.accessToken))).status).toBe(403);
    expect((await request(app).patch('/company').set(auth(s.proToken)).send({ name: 'Nova' })).status).toBe(403);
  });
});
