import { describe, it, expect, afterAll } from 'vitest';
import { cleanupTestData } from './helpers.js';
import { request, app, prisma, createClient, auth, at, futureDate, uniq, setup, bookAndConfirm, shiftTo } from './bookingHelpers.js';

// Testes de integração: precisam do PostgreSQL com as migrations aplicadas.
afterAll(async () => {
  await cleanupTestData();
  await prisma.$disconnect();
});

const post = (token, path, body) => request(app).post(path).set(auth(token)).send(body ?? {});
const get = (token, path) => request(app).get(path).set(auth(token));
const iso = (daysAgo) => new Date(Date.now() - daysAgo * 86400000).toISOString();

// Conclui um atendimento (R$ 50) pela API: agenda, confirma, move para "agora", inicia e conclui.
async function completed(s, hhmm = '09:00', offsetMinutes = 5) {
  const id = await bookAndConfirm(s, at(futureDate(), hhmm));
  await shiftTo(id, offsetMinutes);
  await post(s.proToken, `/appointments/${id}/start`);
  const done = await post(s.proToken, `/appointments/${id}/complete`);
  expect(done.status).toBe(200);
  return id;
}

const receipt = (token, paymentId, amount, extra = {}) =>
  post(token, `/payments/${paymentId}/entries`, { type: 'RECEIPT', amount, method: 'PIX', ...extra });
const refund = (token, paymentId, amount, extra = {}) =>
  post(token, `/payments/${paymentId}/entries`, { type: 'REFUND', amount, method: 'PIX', ...extra });

describe('cobrança gerada ao concluir o atendimento', () => {
  it('cria o pagamento Pendente com o valor devido (preço do agendamento)', async () => {
    const s = await setup();
    const appointmentId = await completed(s);
    // mudar o preço do serviço depois não altera a cobrança já gerada
    await request(app).patch(`/services/${s.serviceId}`).set(auth(s.accessToken)).send({ price: 99 });

    const list = await get(s.accessToken, '/payments');
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(1);
    const p = list.body.data[0];
    expect(p.appointmentId).toBe(appointmentId);
    expect(p.status).toBe('PENDING');
    expect(p.amountDue).toBe('50.00');
    expect(p.paidAmount).toBe('0.00');
    expect(p.outstanding).toBe('50.00');
    expect(p.client.name).toBe('Cliente Teste');
    expect(p.appointment.service.name).toBe('Corte');
  });

  it('agendamentos não concluídos não geram cobrança', async () => {
    const s = await setup();
    await bookAndConfirm(s, at(futureDate(), '09:00'));
    expect((await get(s.accessToken, '/payments')).body.total).toBe(0);
  });

  it('POST /payments cria a cobrança de um atendimento concluído sem cobrança; recusa duplicidade e não concluídos', async () => {
    const s = await setup();
    const confirmed = await bookAndConfirm(s, at(futureDate(), '09:00'));
    expect((await post(s.accessToken, '/payments', { appointmentId: confirmed })).status).toBe(409); // não concluído

    // atendimento concluído "antigo", criado direto no banco, sem cobrança
    const row = await prisma.appointment.create({
      data: {
        companyId: s.company.id,
        clientId: s.clientId,
        professionalId: s.professionalId,
        serviceId: s.serviceId,
        startsAt: new Date(Date.now() - 3 * 86400000),
        endsAt: new Date(Date.now() - 3 * 86400000 + 30 * 60000),
        status: 'COMPLETED',
        price: '80.00',
        durationMinutes: 30,
      },
    });
    const created = await post(s.accessToken, '/payments', { appointmentId: row.id });
    expect(created.status).toBe(201);
    expect(created.body.payment.amountDue).toBe('80.00');
    expect(created.body.payment.status).toBe('PENDING');
    expect((await post(s.accessToken, '/payments', { appointmentId: row.id })).status).toBe(409);
    expect(await prisma.payment.count({ where: { appointmentId: row.id } })).toBe(1);

    const other = await setup();
    expect((await post(other.accessToken, '/payments', { appointmentId: row.id })).status).toBe(404);
    expect((await post(s.client.accessToken, '/payments', { appointmentId: row.id })).status).toBe(403);
  });

  it('atendimento de valor zero nasce Pago e não aceita recebimento', async () => {
    const s = await setup();
    const row = await prisma.appointment.create({
      data: {
        companyId: s.company.id,
        clientId: s.clientId,
        professionalId: s.professionalId,
        serviceId: s.serviceId,
        startsAt: new Date(Date.now() - 86400000),
        endsAt: new Date(Date.now() - 86400000 + 30 * 60000),
        status: 'COMPLETED',
        price: '0.00',
        durationMinutes: 30,
      },
    });
    const created = await post(s.accessToken, '/payments', { appointmentId: row.id });
    expect(created.body.payment.status).toBe('PAID');
    expect((await receipt(s.accessToken, created.body.payment.id, 10)).status).toBe(409);
  });
});

describe('recebimentos', () => {
  it('Pendente -> Parcial -> Pago, sem permitir passar do valor devido', async () => {
    const s = await setup();
    await completed(s);
    const id = (await get(s.accessToken, '/payments')).body.data[0].id;

    const first = await receipt(s.accessToken, id, 20, { method: 'PIX', note: 'sinal' });
    expect(first.status).toBe(201);
    expect(first.body.payment.status).toBe('PARTIAL');
    expect(first.body.payment.paidAmount).toBe('20.00');
    expect(first.body.payment.outstanding).toBe('30.00');
    expect(first.body.duplicate).toBe(false);

    const tooMuch = await receipt(s.accessToken, id, 40);
    expect(tooMuch.status).toBe(409);
    expect((await get(s.accessToken, `/payments/${id}`)).body.payment.paidAmount).toBe('20.00');

    const rest = await receipt(s.accessToken, id, 30, { method: 'CASH' });
    expect(rest.body.payment.status).toBe('PAID');
    expect(rest.body.payment.outstanding).toBe('0.00');
    expect(rest.body.payment.entries.map((e) => [e.type, e.amount, e.method])).toEqual([
      ['RECEIPT', '20.00', 'PIX'],
      ['RECEIPT', '30.00', 'CASH'],
    ]);
    expect((await receipt(s.accessToken, id, 0.01)).status).toBe(409); // já está pago

    // auditoria sem dados sensíveis, com os valores
    const logs = await prisma.auditLog.findMany({ where: { companyId: s.company.id, action: 'PAYMENT_RECEIPT_REGISTERED' } });
    expect(logs).toHaveLength(2);
  });

  it('valida valor, método, data e chave (400)', async () => {
    const s = await setup();
    await completed(s);
    const id = (await get(s.accessToken, '/payments')).body.data[0].id;
    const body = (extra) => ({ type: 'RECEIPT', amount: 10, method: 'PIX', ...extra });
    const send = (extra) => post(s.accessToken, `/payments/${id}/entries`, body(extra));

    expect((await send({ amount: 0 })).status).toBe(400);
    expect((await send({ amount: -5 })).status).toBe(400);
    expect((await send({ amount: 10.123 })).status).toBe(400);
    expect((await send({ amount: '10' })).status).toBe(400);
    expect((await send({ method: 'BITCOIN' })).status).toBe(400);
    expect((await send({ type: 'DESCONTO' })).status).toBe(400);
    expect((await send({ occurredAt: new Date(Date.now() + 86400000).toISOString() })).status).toBe(400);
    expect((await send({ idempotencyKey: 'curta' })).status).toBe(400);
    expect((await send({ paidAmount: 50 })).status).toBe(400); // campo extra
    expect((await request(app).get('/payments/123').set(auth(s.accessToken))).status).toBe(400);
    expect(await prisma.paymentEntry.count({ where: { companyId: s.company.id } })).toBe(0);
  });

  it('centavos somam sem erro de arredondamento (0,10 + 0,20 + 49,70 = 50,00)', async () => {
    const s = await setup();
    await completed(s);
    const id = (await get(s.accessToken, '/payments')).body.data[0].id;
    await receipt(s.accessToken, id, 0.1);
    await receipt(s.accessToken, id, 0.2);
    const last = await receipt(s.accessToken, id, 49.7);
    expect(last.body.payment.paidAmount).toBe('50.00');
    expect(last.body.payment.status).toBe('PAID');
  });
});

describe('estornos', () => {
  it('estorno parcial e total, sem passar do que foi recebido; depois pode receber de novo', async () => {
    const s = await setup();
    await completed(s);
    const id = (await get(s.accessToken, '/payments')).body.data[0].id;

    expect((await refund(s.accessToken, id, 10)).status).toBe(409); // nada recebido ainda
    await receipt(s.accessToken, id, 50);

    const partial = await refund(s.accessToken, id, 10);
    expect(partial.status).toBe(201);
    expect(partial.body.payment.status).toBe('PARTIAL');
    expect(partial.body.payment.paidAmount).toBe('40.00');

    expect((await refund(s.accessToken, id, 40.01)).status).toBe(409);
    const full = await refund(s.accessToken, id, 40);
    expect(full.body.payment.status).toBe('REFUNDED');
    expect(full.body.payment.paidAmount).toBe('0.00');
    expect(full.body.payment.outstanding).toBe('0.00');
    expect((await refund(s.accessToken, id, 1)).status).toBe(409);

    // o histórico continua inteiro: nada foi apagado nem alterado
    expect(full.body.payment.entries.map((e) => [e.type, e.amount])).toEqual([
      ['RECEIPT', '50.00'],
      ['REFUND', '10.00'],
      ['REFUND', '40.00'],
    ]);

    const again = await receipt(s.accessToken, id, 50);
    expect(again.body.payment.status).toBe('PAID');
    expect(again.body.payment.paidAmount).toBe('50.00');
  });

  it('não existem rotas para editar ou apagar lançamentos', async () => {
    const s = await setup();
    await completed(s);
    const id = (await get(s.accessToken, '/payments')).body.data[0].id;
    const created = await receipt(s.accessToken, id, 10);
    const entryId = created.body.payment.entries[0].id;
    expect((await request(app).delete(`/payments/${id}/entries/${entryId}`).set(auth(s.accessToken))).status).toBe(404);
    expect((await request(app).patch(`/payments/${id}/entries/${entryId}`).set(auth(s.accessToken)).send({ amount: 1 })).status).toBe(404);
    expect((await request(app).delete(`/payments/${id}`).set(auth(s.accessToken))).status).toBe(404);
    expect((await request(app).patch(`/payments/${id}`).set(auth(s.accessToken)).send({ status: 'PAID' })).status).toBe(404);
  });
});

describe('proteção contra duplicidade e concorrência', () => {
  it('repetir a mesma requisição (mesma idempotencyKey) não lança duas vezes', async () => {
    const s = await setup();
    await completed(s);
    const id = (await get(s.accessToken, '/payments')).body.data[0].id;
    const key = `chave-${uniq()}`;

    const first = await receipt(s.accessToken, id, 20, { idempotencyKey: key });
    const second = await receipt(s.accessToken, id, 20, { idempotencyKey: key });
    expect(first.status).toBe(201);
    expect(second.status).toBe(200);
    expect(second.body.duplicate).toBe(true);
    expect(second.body.payment.paidAmount).toBe('20.00');
    expect(await prisma.paymentEntry.count({ where: { paymentId: id } })).toBe(1);
  });

  it('a mesma chave em outro pagamento é recusada (409)', async () => {
    const s = await setup();
    await completed(s, '09:00', 5);
    await completed(s, '10:00', 45);
    const [a, b] = (await get(s.accessToken, '/payments?order=asc')).body.data;
    const key = `chave-${uniq()}`;
    expect((await receipt(s.accessToken, a.id, 10, { idempotencyKey: key })).status).toBe(201);
    expect((await receipt(s.accessToken, b.id, 10, { idempotencyKey: key })).status).toBe(409);
  });

  it('CONCORRÊNCIA: duas requisições idênticas simultâneas geram um único lançamento', async () => {
    const s = await setup();
    await completed(s);
    const id = (await get(s.accessToken, '/payments')).body.data[0].id;
    const key = `chave-${uniq()}`;
    const results = await Promise.all([receipt(s.accessToken, id, 30, { idempotencyKey: key }), receipt(s.accessToken, id, 30, { idempotencyKey: key })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(await prisma.paymentEntry.count({ where: { paymentId: id } })).toBe(1);
  });

  it('CONCORRÊNCIA: dois recebimentos que juntos passariam do valor devido: só um é aceito', async () => {
    const s = await setup();
    await completed(s);
    const id = (await get(s.accessToken, '/payments')).body.data[0].id;
    const results = await Promise.all([receipt(s.accessToken, id, 30), receipt(s.accessToken, id, 30)]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const p = await prisma.payment.findUnique({ where: { id } });
    expect(p.paidAmount.toFixed(2)).toBe('30.00');
    expect(p.status).toBe('PARTIAL');
  });

  it('o saldo guardado no pagamento sempre bate com a soma dos lançamentos', async () => {
    const s = await setup();
    await completed(s);
    const id = (await get(s.accessToken, '/payments')).body.data[0].id;
    await receipt(s.accessToken, id, 35.5);
    await refund(s.accessToken, id, 5.25);
    await receipt(s.accessToken, id, 10);
    const entries = await prisma.paymentEntry.findMany({ where: { paymentId: id } });
    const net = entries.reduce((sum, e) => sum + (e.type === 'RECEIPT' ? 1 : -1) * Math.round(Number(e.amount.toString()) * 100), 0);
    const p = await prisma.payment.findUnique({ where: { id } });
    expect(Math.round(Number(p.paidAmount.toString()) * 100)).toBe(net);
    expect(net).toBe(4025);
    expect(p.status).toBe('PARTIAL');
  });
});

describe('permissões e isolamento do financeiro', () => {
  it('cliente vê só os próprios pagamentos, sem anotações internas; profissional não acessa nada (403)', async () => {
    const s = await setup();
    const other = await createClient(s.slug);
    await completed(s);
    const id = (await get(s.accessToken, '/payments')).body.data[0].id;
    await receipt(s.accessToken, id, 20, { note: 'Anotação interna da recepção' });

    const mine = await get(s.client.accessToken, '/payments');
    expect(mine.status).toBe(200);
    expect(mine.body.total).toBe(1);
    const detail = await get(s.client.accessToken, `/payments/${id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.payment.entries).toHaveLength(1);
    expect(detail.body.payment.entries[0]).not.toHaveProperty('note');
    expect(detail.body.payment.entries[0]).not.toHaveProperty('createdBy');
    expect(JSON.stringify(detail.body)).not.toContain('Anotação interna');

    // outro cliente da mesma empresa não vê, nem "fura" o filtro
    expect((await get(other.accessToken, '/payments')).body.total).toBe(0);
    expect((await get(other.accessToken, `/payments/${id}`)).status).toBe(404);
    const clientRow = await prisma.client.findUnique({ where: { userId: s.client.user.id } });
    expect((await get(other.accessToken, `/payments?clientId=${clientRow.id}`)).body.total).toBe(0);

    // profissional: financeiro administrativo é proibido
    for (const path of ['/payments', `/payments/${id}`, '/finance/summary', '/finance/entries', '/expenses']) {
      expect((await get(s.proToken, path)).status, path).toBe(403);
    }
    expect((await receipt(s.proToken, id, 10)).status).toBe(403);
    // cliente não registra nada nem acessa o restante do financeiro
    expect((await receipt(s.client.accessToken, id, 10)).status).toBe(403);
    for (const path of ['/finance/summary', '/finance/entries', '/expenses']) {
      expect((await get(s.client.accessToken, path)).status, path).toBe(403);
    }
    expect((await request(app).get('/payments')).status).toBe(401);
  });

  it('empresa A não vê, nem lança em pagamento da empresa B (404)', async () => {
    const a = await setup();
    const b = await setup();
    await completed(b);
    const id = (await get(b.accessToken, '/payments')).body.data[0].id;

    expect((await get(a.accessToken, `/payments/${id}`)).status).toBe(404);
    expect((await receipt(a.accessToken, id, 10)).status).toBe(404);
    expect((await get(a.accessToken, '/payments')).body.total).toBe(0);
    expect(await prisma.paymentEntry.count({ where: { paymentId: id } })).toBe(0);
  });

  it('listagem filtra por status, cliente e paginação', async () => {
    const s = await setup();
    await completed(s, '09:00', 5);
    await completed(s, '10:00', 45);
    const all = (await get(s.accessToken, '/payments?order=asc')).body.data;
    await receipt(s.accessToken, all[0].id, 50);

    expect((await get(s.accessToken, '/payments?status=PAID')).body.total).toBe(1);
    expect((await get(s.accessToken, '/payments?status=PENDING')).body.total).toBe(1);
    expect((await get(s.accessToken, '/payments?pageSize=1')).body.data).toHaveLength(1);
    expect((await get(s.accessToken, `/payments?appointmentId=${all[1].appointmentId}`)).body.total).toBe(1);
    expect((await get(s.accessToken, '/payments?status=INVALIDO')).status).toBe(400);
    expect((await get(s.accessToken, '/payments?pageSize=1000')).status).toBe(400);
  });
});

describe('despesas', () => {
  const addExpense = (token, extra = {}) =>
    post(token, '/expenses', { description: 'Aluguel de novembro', category: 'Aluguel', amount: 1500, ...extra });

  it('cria, consulta, lista com filtros e valida', async () => {
    const s = await setup();
    const created = await addExpense(s.accessToken, { incurredAt: iso(5), method: 'BANK_TRANSFER' });
    expect(created.status).toBe(201);
    expect(created.body.expense.amount).toBe('1500.00');
    expect(created.body.expense.voidedAt).toBeNull();
    await addExpense(s.accessToken, { description: 'Produtos', category: 'Material', amount: 89.9, incurredAt: iso(1) });

    expect((await get(s.accessToken, `/expenses/${created.body.expense.id}`)).body.expense.description).toBe('Aluguel de novembro');
    expect((await get(s.accessToken, '/expenses')).body.total).toBe(2);
    expect((await get(s.accessToken, '/expenses?category=aluguel')).body.total).toBe(1);
    expect((await get(s.accessToken, '/expenses?pageSize=1')).body.data).toHaveLength(1);
    const range = await get(s.accessToken, `/expenses?from=${encodeURIComponent(iso(3))}&to=${encodeURIComponent(iso(0))}`);
    expect(range.body.data.map((e) => e.category)).toEqual(['Material']);

    for (const bad of [{ amount: 0 }, { amount: -1 }, { amount: 1.999 }, { description: 'a' }, { category: '' }, { method: 'FIADO' }, { extra: 1 }]) {
      expect((await addExpense(s.accessToken, bad)).status, JSON.stringify(bad)).toBe(400);
    }
  });

  it('editar guarda o valor anterior na auditoria; anular tira dos totais mas mantém o registro', async () => {
    const s = await setup();
    const { body } = await addExpense(s.accessToken, { amount: 100 });
    const id = body.expense.id;

    const edited = await request(app).patch(`/expenses/${id}`).set(auth(s.accessToken)).send({ amount: 120.5, note: 'reajuste' });
    expect(edited.status).toBe(200);
    expect(edited.body.expense.amount).toBe('120.50');
    const log = await prisma.auditLog.findFirst({ where: { companyId: s.company.id, action: 'EXPENSE_UPDATED', entityId: id } });
    expect(log.details.previous.amount).toBe('100.00');
    expect((await request(app).patch(`/expenses/${id}`).set(auth(s.accessToken)).send({})).status).toBe(400);

    expect((await post(s.accessToken, `/expenses/${id}/void`, {})).status).toBe(400); // motivo obrigatório
    const voided = await post(s.accessToken, `/expenses/${id}/void`, { reason: 'Lançada em duplicidade' });
    expect(voided.status).toBe(200);
    expect(voided.body.expense.voidedAt).toBeTruthy();
    expect((await post(s.accessToken, `/expenses/${id}/void`, { reason: 'De novo' })).status).toBe(409);
    expect((await request(app).patch(`/expenses/${id}`).set(auth(s.accessToken)).send({ amount: 1 })).status).toBe(409);

    expect((await get(s.accessToken, '/expenses')).body.total).toBe(0);
    expect((await get(s.accessToken, '/expenses?includeVoided=true')).body.total).toBe(1);
    expect(await prisma.expense.count({ where: { id } })).toBe(1);
    expect((await request(app).delete(`/expenses/${id}`).set(auth(s.accessToken))).status).toBe(404);
  });

  it('empresa A não vê nem altera despesa da empresa B', async () => {
    const a = await setup();
    const b = await setup();
    const { body } = await addExpense(b.accessToken);
    const id = body.expense.id;
    expect((await get(a.accessToken, `/expenses/${id}`)).status).toBe(404);
    expect((await request(app).patch(`/expenses/${id}`).set(auth(a.accessToken)).send({ amount: 1 })).status).toBe(404);
    expect((await post(a.accessToken, `/expenses/${id}/void`, { reason: 'Tentativa indevida' })).status).toBe(404);
    expect((await get(a.accessToken, '/expenses')).body.total).toBe(0);
    expect((await prisma.expense.findUnique({ where: { id } })).voidedAt).toBeNull();
  });
});

describe('resumo financeiro e histórico', () => {
  // Monta um cenário com números exatos, direto no banco:
  //  A: devido 50, recebido 50 (PIX, há 2 dias)                       -> Pago
  //  B: devido 50, recebido 30 (dinheiro, há 3 dias), estorno 10 (há 1) -> Parcial, líquido 20
  //  C: devido 50, nada recebido                                      -> Pendente
  //  D: devido 50, recebido 50 (dinheiro) há 60 dias                  -> fora do período padrão
  async function seed(s) {
    const mkAppointment = async (daysAgo, price = '50.00') => {
      const startsAt = new Date(new Date(Date.now() - daysAgo * 86400000).setUTCHours(13, 0, 0, 0));
      return prisma.appointment.create({
        data: {
          companyId: s.company.id,
          clientId: s.clientId,
          professionalId: s.professionalId,
          serviceId: s.serviceId,
          startsAt,
          endsAt: new Date(startsAt.getTime() + 30 * 60000),
          status: 'COMPLETED',
          price,
          durationMinutes: 30,
        },
      });
    };
    const mkPayment = (appointment, paidAmount, status) =>
      prisma.payment.create({
        data: { companyId: s.company.id, appointmentId: appointment.id, clientId: s.clientId, amountDue: '50.00', paidAmount, status },
      });
    const mkEntry = (payment, type, amount, method, daysAgo) =>
      prisma.paymentEntry.create({
        data: { companyId: s.company.id, paymentId: payment.id, type, amount, method, occurredAt: new Date(Date.now() - daysAgo * 86400000), createdById: s.admin.id },
      });

    const pa = await mkPayment(await mkAppointment(2), '50.00', 'PAID');
    const pb = await mkPayment(await mkAppointment(3), '20.00', 'PARTIAL');
    await mkPayment(await mkAppointment(4), '0.00', 'PENDING');
    const pd = await mkPayment(await mkAppointment(60), '50.00', 'PAID');
    await mkEntry(pa, 'RECEIPT', '50.00', 'PIX', 2);
    await mkEntry(pb, 'RECEIPT', '30.00', 'CASH', 3);
    await mkEntry(pb, 'REFUND', '10.00', 'CASH', 1);
    await mkEntry(pd, 'RECEIPT', '50.00', 'CASH', 60);

    const mkExpense = (description, category, amount, daysAgo, extra = {}) =>
      prisma.expense.create({
        data: { companyId: s.company.id, description, category, amount, incurredAt: new Date(Date.now() - daysAgo * 86400000), createdById: s.admin.id, ...extra },
      });
    await mkExpense('Aluguel', 'Aluguel', '100.00', 5);
    await mkExpense('Produtos', 'Material', '40.50', 2);
    await mkExpense('Lançada errado', 'Material', '999.00', 1, { voidedAt: new Date(), voidReason: 'Erro' });
    await mkExpense('Aluguel antigo', 'Aluguel', '70.00', 90);
  }

  it('calcula receita, despesas, lucro estimado e valor a receber do período', async () => {
    const s = await setup();
    await seed(s);

    const res = await get(s.accessToken, '/finance/summary');
    expect(res.status).toBe(200);
    const r = res.body;
    expect(r.receipts).toBe('80.00'); // 50 + 30 (o recebimento de 60 dias atrás fica de fora)
    expect(r.refunds).toBe('10.00');
    expect(r.revenue).toBe('70.00');
    expect(r.expenses).toBe('140.50'); // 100 + 40,50 (anulada e antiga ficam de fora)
    expect(r.estimatedProfit).toBe('-70.50'); // 70,00 - 140,50
    expect(r.receivable).toBe('80.00'); // B falta 30 + C falta 50 (Pendente NÃO é receita)
    expect(r.byMethod).toEqual([
      { method: 'CASH', received: '30.00', refunded: '10.00', net: '20.00' },
      { method: 'PIX', received: '50.00', refunded: '0.00', net: '50.00' },
    ]);
    expect(r.expensesByCategory).toEqual([
      { category: 'Aluguel', total: '100.00' },
      { category: 'Material', total: '40.50' },
    ]);
  });

  it('respeita o período, devolve zeros quando vazio e valida datas', async () => {
    const s = await setup();
    await seed(s);

    const wide = await get(s.accessToken, `/finance/summary?from=${encodeURIComponent(iso(80))}`);
    expect(wide.body.receipts).toBe('130.00'); // inclui o de 60 dias atrás
    expect(wide.body.expenses).toBe('140.50');

    const empty = await get(s.accessToken, `/finance/summary?from=${encodeURIComponent(iso(200))}&to=${encodeURIComponent(iso(150))}`);
    expect(empty.body).toMatchObject({ receipts: '0.00', refunds: '0.00', revenue: '0.00', expenses: '0.00', estimatedProfit: '0.00', receivable: '0.00', byMethod: [], expensesByCategory: [] });

    expect((await get(s.accessToken, `/finance/summary?from=${encodeURIComponent(iso(0))}&to=${encodeURIComponent(iso(5))}`)).status).toBe(400);
    expect((await get(s.accessToken, `/finance/summary?from=${encodeURIComponent(iso(500))}`)).status).toBe(400);
    expect((await get(s.accessToken, '/finance/summary?from=ontem')).status).toBe(400);
  });

  it('o resumo da empresa A não mistura dados da empresa B', async () => {
    const a = await setup();
    const b = await setup();
    await seed(b);
    const res = await get(a.accessToken, '/finance/summary');
    expect(res.body).toMatchObject({ receipts: '0.00', expenses: '0.00', receivable: '0.00' });
    expect((await get(a.accessToken, '/finance/entries')).body.total).toBe(0);
  });

  it('histórico de lançamentos: ordem, filtros e paginação', async () => {
    const s = await setup();
    await seed(s);

    const all = await get(s.accessToken, '/finance/entries');
    expect(all.body.total).toBe(4);
    const dates = all.body.data.map((e) => e.occurredAt);
    expect([...dates].sort().reverse()).toEqual(dates); // mais recente primeiro
    expect(all.body.data[0].payment.appointment.client.name).toBe('Cliente Teste');
    expect(all.body.data[0].payment.appointment.service.name).toBe('Corte');

    expect((await get(s.accessToken, '/finance/entries?type=REFUND')).body.total).toBe(1);
    expect((await get(s.accessToken, '/finance/entries?method=PIX')).body.total).toBe(1);
    expect((await get(s.accessToken, '/finance/entries?pageSize=3')).body.data).toHaveLength(3);
    expect((await get(s.accessToken, '/finance/entries?page=2&pageSize=3')).body.data).toHaveLength(1);
    const range = await get(s.accessToken, `/finance/entries?from=${encodeURIComponent(iso(10))}`);
    expect(range.body.total).toBe(3);
    expect((await get(s.accessToken, '/finance/entries?method=FIADO')).status).toBe(400);
  });
});
