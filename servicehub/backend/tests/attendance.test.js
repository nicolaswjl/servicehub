import { describe, it, expect, afterAll } from 'vitest';
import { cleanupTestData } from './helpers.js';
import { request, app, prisma, PASSWORD, auth, at, futureDate, uniq, setup, book, bookAndConfirm, shiftTo } from './bookingHelpers.js';

// Testes de integração: precisam do PostgreSQL com as migrations aplicadas.
afterAll(async () => {
  await cleanupTestData();
  await prisma.$disconnect();
});

const post = (token, path, body) => request(app).post(path).set(auth(token)).send(body ?? {});

describe('fluxo completo do atendimento', () => {
  it('confirmar -> iniciar -> concluir, com horários reais, observações e histórico', async () => {
    const s = await setup();
    const id = await bookAndConfirm(s, at(futureDate(), '09:00'));
    await shiftTo(id, 10); // começa daqui a 10 minutos

    const started = await post(s.proToken, `/appointments/${id}/start`);
    expect(started.status).toBe(200);
    expect(started.body.appointment.status).toBe('IN_PROGRESS');
    expect(started.body.appointment.startedAt).toBeTruthy();
    expect(started.body.appointment.completedAt).toBeNull();

    const done = await post(s.proToken, `/appointments/${id}/complete`, { notes: 'Cliente pediu corte mais curto na próxima vez.' });
    expect(done.status).toBe(200);
    expect(done.body.appointment.status).toBe('COMPLETED');
    expect(done.body.appointment.completedAt).toBeTruthy();
    expect(new Date(done.body.appointment.completedAt) >= new Date(done.body.appointment.startedAt)).toBe(true);
    expect(done.body.appointment.professionalNotes).toBe('Cliente pediu corte mais curto na próxima vez.');

    const detail = await request(app).get(`/appointments/${id}`).set(auth(s.accessToken));
    expect(detail.body.appointment.history.map((h) => h.action)).toEqual(['CREATED', 'CONFIRMED', 'STARTED', 'COMPLETED']);
    expect(detail.body.appointment.history[3].fromStatus).toBe('IN_PROGRESS');
    expect(detail.body.appointment.history[3].toStatus).toBe('COMPLETED');
    // As observações não vazam para o histórico nem para a auditoria.
    expect(JSON.stringify(detail.body.appointment.history)).not.toContain('corte mais curto');
    const logs = await prisma.auditLog.findMany({ where: { companyId: s.company.id } });
    expect(JSON.stringify(logs)).not.toContain('corte mais curto');
    expect(logs.some((l) => l.action === 'APPOINTMENT_STARTED')).toBe(true);
    expect(logs.some((l) => l.action === 'APPOINTMENT_COMPLETED')).toBe(true);
  });

  it('o administrador também pode iniciar e concluir', async () => {
    const s = await setup();
    const id = await bookAndConfirm(s, at(futureDate(), '09:00'));
    await shiftTo(id, 5);
    expect((await post(s.accessToken, `/appointments/${id}/start`)).status).toBe(200);
    expect((await post(s.accessToken, `/appointments/${id}/complete`)).status).toBe(200);
  });

  it('observações internas ficam visíveis para profissional e administrador, mas nunca para o cliente', async () => {
    const s = await setup();
    const id = await bookAndConfirm(s, at(futureDate(), '09:00'));
    await shiftTo(id, 5);
    await post(s.proToken, `/appointments/${id}/start`);
    await post(s.proToken, `/appointments/${id}/complete`, { notes: 'Segredo do profissional' });

    const asClient = await request(app).get(`/appointments/${id}`).set(auth(s.client.accessToken));
    expect(asClient.status).toBe(200);
    expect(asClient.body.appointment).not.toHaveProperty('professionalNotes');
    expect(JSON.stringify(asClient.body)).not.toContain('Segredo do profissional');
    const listClient = await request(app).get('/appointments').set(auth(s.client.accessToken));
    expect(JSON.stringify(listClient.body)).not.toContain('Segredo do profissional');

    expect((await request(app).get(`/appointments/${id}`).set(auth(s.proToken))).body.appointment.professionalNotes).toBe('Segredo do profissional');
    expect((await request(app).get(`/appointments/${id}`).set(auth(s.accessToken))).body.appointment.professionalNotes).toBe('Segredo do profissional');
  });
});

describe('transições inválidas', () => {
  it('não pula etapas e não repete transições (409)', async () => {
    const s = await setup();
    const id = (await book(s.client.accessToken, s, at(futureDate(), '09:00'))).body.appointment.id; // Agendado
    await shiftTo(id, 5);

    expect((await post(s.proToken, `/appointments/${id}/start`)).status).toBe(409); // Agendado -> Em andamento
    expect((await post(s.proToken, `/appointments/${id}/complete`)).status).toBe(409); // Agendado -> Concluído
    expect((await post(s.proToken, `/appointments/${id}/no-show`)).status).toBe(409); // Agendado -> Não compareceu

    await post(s.proToken, `/appointments/${id}/confirm`);
    expect((await post(s.proToken, `/appointments/${id}/complete`)).status).toBe(409); // Confirmado -> Concluído
    expect((await post(s.proToken, `/appointments/${id}/confirm`)).status).toBe(409);

    expect((await post(s.proToken, `/appointments/${id}/start`)).status).toBe(200);
    expect((await post(s.proToken, `/appointments/${id}/start`)).status).toBe(409); // já em andamento
    expect((await post(s.proToken, `/appointments/${id}/cancel`)).status).toBe(409); // não cancela o que já começou
    expect((await post(s.proToken, `/appointments/${id}/no-show`)).status).toBe(409);

    expect((await post(s.proToken, `/appointments/${id}/complete`)).status).toBe(200);
    for (const action of ['start', 'complete', 'no-show', 'confirm', 'cancel']) {
      expect((await post(s.accessToken, `/appointments/${id}/${action}`)).status, action).toBe(409);
    }
    const res = await post(s.accessToken, `/appointments/${id}/start`);
    expect(res.body.message).toContain('Concluído');
  });

  it('não inicia com mais de 60 minutos de antecedência; não marca falta antes do horário', async () => {
    const s = await setup();
    const far = await bookAndConfirm(s, at(futureDate(), '09:00')); // daqui a 7 dias
    expect((await post(s.proToken, `/appointments/${far}/start`)).status).toBe(409);
    expect((await post(s.proToken, `/appointments/${far}/no-show`)).status).toBe(409);

    await shiftTo(far, 90); // ainda faltam 90 minutos
    expect((await post(s.proToken, `/appointments/${far}/start`)).status).toBe(409);
    await shiftTo(far, 50); // dentro da janela de 60 minutos
    expect((await post(s.proToken, `/appointments/${far}/start`)).status).toBe(200);
  });

  it('um profissional não tem dois atendimentos em andamento ao mesmo tempo', async () => {
    const s = await setup();
    const a = await bookAndConfirm(s, at(futureDate(), '09:00'));
    const b = await bookAndConfirm(s, at(futureDate(), '10:00'));
    await shiftTo(a, 10, 30);
    await shiftTo(b, 45, 30);

    expect((await post(s.proToken, `/appointments/${a}/start`)).status).toBe(200);
    const second = await post(s.proToken, `/appointments/${b}/start`);
    expect(second.status).toBe(409);
    expect((await prisma.appointment.findUnique({ where: { id: b } })).status).toBe('CONFIRMED');

    await post(s.proToken, `/appointments/${a}/complete`);
    expect((await post(s.proToken, `/appointments/${b}/start`)).status).toBe(200);
  });

  it('CONCORRÊNCIA: dois inícios simultâneos para o mesmo profissional deixam só um em andamento', async () => {
    const s = await setup();
    const a = await bookAndConfirm(s, at(futureDate(), '09:00'));
    const b = await bookAndConfirm(s, at(futureDate(), '10:00'));
    await shiftTo(a, 10, 30);
    await shiftTo(b, 45, 30);
    const results = await Promise.all([post(s.proToken, `/appointments/${a}/start`), post(s.proToken, `/appointments/${b}/start`)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.appointment.count({ where: { professionalId: s.professionalId, status: 'IN_PROGRESS' } })).toBe(1);
  });
});

describe('não comparecimento', () => {
  it('depois do horário, o profissional marca falta; fica registrado e não volta atrás', async () => {
    const s = await setup();
    const id = await bookAndConfirm(s, at(futureDate(), '09:00'));
    await shiftTo(id, -120, 30); // começou há 2 horas

    const res = await post(s.proToken, `/appointments/${id}/no-show`);
    expect(res.status).toBe(200);
    expect(res.body.appointment.status).toBe('NO_SHOW');

    const detail = await request(app).get(`/appointments/${id}`).set(auth(s.accessToken));
    expect(detail.body.appointment.history.map((h) => h.action)).toEqual(['CREATED', 'CONFIRMED', 'NO_SHOW']);
    expect((await post(s.proToken, `/appointments/${id}/start`)).status).toBe(409);
    expect((await post(s.proToken, `/appointments/${id}/cancel`)).status).toBe(409);
  });

  it('a falta libera o horário do profissional (a restrição do banco aceita um novo agendamento no mesmo período)', async () => {
    const s = await setup();
    const id = await bookAndConfirm(s, at(futureDate(), '09:00'));
    const base = await shiftTo(id, -120, 30);
    await post(s.proToken, `/appointments/${id}/no-show`);

    await expect(
      prisma.appointment.create({
        data: {
          companyId: s.company.id,
          clientId: s.clientId,
          professionalId: s.professionalId,
          serviceId: s.serviceId,
          startsAt: base.startsAt,
          endsAt: base.endsAt,
          price: '50.00',
          durationMinutes: 30,
        },
      })
    ).resolves.toBeTruthy();
  });
});

describe('permissões e isolamento do atendimento', () => {
  it('cliente não inicia, conclui nem marca falta (403)', async () => {
    const s = await setup();
    const id = await bookAndConfirm(s, at(futureDate(), '09:00'));
    await shiftTo(id, 5);
    for (const action of ['start', 'complete', 'no-show']) {
      expect((await post(s.client.accessToken, `/appointments/${id}/${action}`)).status, action).toBe(403);
    }
    expect((await request(app).put(`/appointments/${id}/professional-notes`).set(auth(s.client.accessToken)).send({ notes: 'x' })).status).toBe(403);
    expect((await prisma.appointment.findUnique({ where: { id } })).status).toBe('CONFIRMED');
  });

  it('outro profissional da mesma empresa e outra empresa recebem 404', async () => {
    const s = await setup();
    const other = await setup();
    const id = await bookAndConfirm(s, at(futureDate(), '09:00'));
    await shiftTo(id, 5);

    const colleague = await post(s.accessToken, '/professionals', { name: 'Colega', email: `colega-${uniq()}@example.com`, password: PASSWORD });
    const colleagueLogin = await request(app).post('/auth/login').send({ companySlug: s.slug, email: colleague.body.professional.email, password: PASSWORD });

    expect((await post(colleagueLogin.body.accessToken, `/appointments/${id}/start`)).status).toBe(404);
    expect((await post(other.proToken, `/appointments/${id}/start`)).status).toBe(404);
    expect((await post(other.accessToken, `/appointments/${id}/start`)).status).toBe(404);
    expect((await prisma.appointment.findUnique({ where: { id } })).status).toBe('CONFIRMED');
  });
});

describe('observações do profissional', () => {
  it('só durante ou depois do atendimento; texto vazio apaga; limite de tamanho', async () => {
    const s = await setup();
    const id = await bookAndConfirm(s, at(futureDate(), '09:00'));
    await shiftTo(id, 5);
    const put = (token, notes) => request(app).put(`/appointments/${id}/professional-notes`).set(auth(token)).send({ notes });

    expect((await put(s.proToken, 'cedo demais')).status).toBe(409); // ainda Confirmado
    await post(s.proToken, `/appointments/${id}/start`);
    const ok = await put(s.proToken, 'Alergia a tintura X');
    expect(ok.status).toBe(200);
    expect(ok.body.appointment.professionalNotes).toBe('Alergia a tintura X');

    expect((await put(s.accessToken, 'Atualizado pelo admin')).body.appointment.professionalNotes).toBe('Atualizado pelo admin');
    expect((await put(s.proToken, '')).body.appointment.professionalNotes).toBeNull();
    expect((await put(s.proToken, 'a'.repeat(2001))).status).toBe(400);
    expect((await request(app).put(`/appointments/${id}/professional-notes`).set(auth(s.proToken)).send({ notes: 'x', extra: 1 })).status).toBe(400);

    await post(s.proToken, `/appointments/${id}/complete`);
    expect((await put(s.proToken, 'Depois de concluir')).status).toBe(200);

    const logs = await prisma.auditLog.findMany({ where: { companyId: s.company.id, action: 'APPOINTMENT_NOTES_UPDATED' } });
    expect(logs.length).toBeGreaterThan(0);
    expect(JSON.stringify(logs)).not.toContain('Alergia');
  });
});

describe('indicadores do profissional', () => {
  // Cria agendamentos "do passado" direto no banco para conferir as contas com números exatos.
  async function seedHistory(s) {
    const other = await prisma.service.create({
      data: { companyId: s.company.id, name: 'Barba', price: '30.00', durationMinutes: 15 },
    });
    const day = (n) => new Date(Date.now() - n * 86400000);
    const row = (n, hour, extra) => {
      const startsAt = new Date(day(n).setUTCHours(hour, 0, 0, 0));
      return {
        companyId: s.company.id,
        clientId: s.clientId,
        professionalId: s.professionalId,
        serviceId: s.serviceId,
        startsAt,
        endsAt: new Date(startsAt.getTime() + 30 * 60000),
        price: '50.00',
        durationMinutes: 30,
        ...extra,
      };
    };
    const done = (n, hour, minutes, extra = {}) => {
      const base = row(n, hour, extra);
      return { ...base, status: 'COMPLETED', startedAt: base.startsAt, completedAt: new Date(base.startsAt.getTime() + minutes * 60000) };
    };
    await prisma.appointment.createMany({
      data: [
        done(1, 13, 30),
        done(2, 13, 20),
        done(3, 13, 10, { serviceId: other.id, price: '30.00' }),
        row(4, 13, { status: 'NO_SHOW' }),
        row(5, 13, { status: 'CANCELLED' }),
        row(6, 13, { status: 'SCHEDULED' }),
        done(60, 13, 40), // fora do período padrão de 30 dias
      ],
    });
  }

  it('calcula totais, taxas, valor concluído, duração média e serviços mais feitos', async () => {
    const s = await setup();
    await seedHistory(s);

    const res = await request(app).get(`/professionals/${s.professionalId}/indicators`).set(auth(s.accessToken));
    expect(res.status).toBe(200);
    const r = res.body;
    expect(r.total).toBe(6);
    expect(r.byStatus).toEqual({ SCHEDULED: 1, CONFIRMED: 0, IN_PROGRESS: 0, COMPLETED: 3, CANCELLED: 1, NO_SHOW: 1 });
    expect(r.completed).toBe(3);
    expect(r.noShow).toBe(1);
    expect(r.cancelled).toBe(1);
    expect(r.attendanceRate).toBe(75); // 3 concluídos / (3 + 1 falta)
    expect(r.cancellationRate).toBe(16.7); // 1 / 6
    expect(r.completedValue).toBe('130.00'); // 50 + 50 + 30
    expect(r.avgActualDurationMinutes).toBe(20); // (30 + 20 + 10) / 3
    expect(r.topServices).toEqual([
      { serviceId: s.serviceId, name: 'Corte', count: 2 },
      { serviceId: expect.any(String), name: 'Barba', count: 1 },
    ]);
  });

  it('respeita o período informado e devolve nulos quando não há base de cálculo', async () => {
    const s = await setup();
    await seedHistory(s);

    const wide = await request(app)
      .get(`/professionals/${s.professionalId}/indicators?from=${encodeURIComponent(new Date(Date.now() - 90 * 86400000).toISOString())}`)
      .set(auth(s.accessToken));
    expect(wide.body.completed).toBe(4); // inclui o de 60 dias atrás

    const empty = await request(app)
      .get(`/professionals/${s.professionalId}/indicators?from=${encodeURIComponent(new Date(Date.now() - 200 * 86400000).toISOString())}&to=${encodeURIComponent(new Date(Date.now() - 150 * 86400000).toISOString())}`)
      .set(auth(s.accessToken));
    expect(empty.body.total).toBe(0);
    expect(empty.body.attendanceRate).toBeNull();
    expect(empty.body.cancellationRate).toBeNull();
    expect(empty.body.avgActualDurationMinutes).toBeNull();
    expect(empty.body.completedValue).toBe('0.00');
    expect(empty.body.topServices).toEqual([]);
  });

  it('valida o período (400)', async () => {
    const s = await setup();
    const url = (q) => `/professionals/${s.professionalId}/indicators?${q}`;
    const now = Date.now();
    expect((await request(app).get(url('from=ontem')).set(auth(s.accessToken))).status).toBe(400);
    expect((await request(app).get(url(`from=${encodeURIComponent(new Date(now).toISOString())}&to=${encodeURIComponent(new Date(now - 86400000).toISOString())}`)).set(auth(s.accessToken))).status).toBe(400);
    expect((await request(app).get(url(`from=${encodeURIComponent(new Date(now - 400 * 86400000).toISOString())}&to=${encodeURIComponent(new Date(now).toISOString())}`)).set(auth(s.accessToken))).status).toBe(400);
  });

  it('o profissional vê só os próprios números (/me e pelo id); cliente e outra empresa são barrados', async () => {
    const s = await setup();
    const other = await setup();
    await seedHistory(s);

    const mine = await request(app).get('/professionals/me/indicators').set(auth(s.proToken));
    expect(mine.status).toBe(200);
    expect(mine.body.completed).toBe(3);
    expect((await request(app).get(`/professionals/${s.professionalId}/indicators`).set(auth(s.proToken))).status).toBe(200);

    // outro profissional da mesma empresa não vê os números deste
    const colleague = await post(s.accessToken, '/professionals', { name: 'Colega', email: `colega-${uniq()}@example.com`, password: PASSWORD });
    const colleagueLogin = await request(app).post('/auth/login').send({ companySlug: s.slug, email: colleague.body.professional.email, password: PASSWORD });
    expect((await request(app).get(`/professionals/${s.professionalId}/indicators`).set(auth(colleagueLogin.body.accessToken))).status).toBe(403);

    expect((await request(app).get(`/professionals/${s.professionalId}/indicators`).set(auth(s.client.accessToken))).status).toBe(403);
    expect((await request(app).get('/professionals/me/indicators').set(auth(s.client.accessToken))).status).toBe(403);
    expect((await request(app).get('/professionals/me/indicators').set(auth(s.accessToken))).status).toBe(403);
    expect((await request(app).get(`/professionals/${s.professionalId}/indicators`).set(auth(other.accessToken))).status).toBe(404);
    expect((await request(app).get(`/professionals/${s.professionalId}/indicators`)).status).toBe(401);
  });
});

describe('limite de agendamentos em aberto por cliente', () => {
  it('cliente com 10 agendamentos em aberto não consegue marcar o 11º (409); administrador não tem esse limite', async () => {
    const s = await setup();
    for (let i = 0; i < 10; i++) {
      const start = new Date(Date.now() + (i + 2) * 86400000);
      await prisma.appointment.create({
        data: {
          companyId: s.company.id,
          clientId: s.clientId,
          professionalId: s.professionalId,
          serviceId: s.serviceId,
          startsAt: start,
          endsAt: new Date(start.getTime() + 30 * 60000),
          status: i % 2 ? 'CONFIRMED' : 'SCHEDULED',
          price: '50.00',
          durationMinutes: 30,
        },
      });
    }
    const res = await book(s.client.accessToken, s, at(futureDate(20), '09:00'));
    expect(res.status).toBe(409);
    expect(res.body.message).toMatch(/10 agendamentos em aberto/);

    const asAdmin = await book(s.accessToken, s, at(futureDate(20), '09:00'), { clientId: s.clientId });
    expect(asAdmin.status).toBe(201);
  });
});
