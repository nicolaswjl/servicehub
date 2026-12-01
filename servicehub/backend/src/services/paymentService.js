import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { checkEntry, computePaymentStatus, fromCents, toCents } from '../utils/money.js';
import * as audit from './auditService.js';
import * as notify from './notificationService.js';

const TX_OPTIONS = { maxWait: 10000, timeout: 20000 };

const paymentSelect = {
  id: true,
  appointmentId: true,
  clientId: true,
  amountDue: true,
  paidAmount: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  appointment: { select: { id: true, startsAt: true, status: true, service: { select: { id: true, name: true } } } },
  client: { select: { id: true, name: true } },
};

const entrySelect = {
  id: true,
  type: true,
  amount: true,
  method: true,
  occurredAt: true,
  note: true,
  createdAt: true,
  createdBy: { select: { id: true, name: true } },
};

// O cliente vê os próprios lançamentos, mas sem as anotações internas nem quem os registrou.
const entryView = (e, actor) => {
  const out = { ...e, amount: e.amount.toFixed(2) };
  if (actor.role === 'CLIENT') {
    delete out.note;
    delete out.createdBy;
  }
  return out;
};

const paymentView = (p, actor, entries) => {
  const dueCents = toCents(p.amountDue);
  const paidCents = toCents(p.paidAmount);
  const out = {
    ...p,
    amountDue: fromCents(dueCents),
    paidAmount: fromCents(paidCents),
    // O que ainda falta receber. Um pagamento totalmente estornado não é "dívida" do cliente.
    outstanding: p.status === 'REFUNDED' ? '0.00' : fromCents(Math.max(dueCents - paidCents, 0)),
  };
  if (entries) out.entries = entries.map((e) => entryView(e, actor));
  return out;
};

// Cliente só enxerga os próprios pagamentos; administrador, todos da empresa.
async function scopeWhere(actor) {
  const where = { companyId: actor.companyId };
  if (actor.role === 'CLIENT') {
    const mine = await prisma.client.findFirst({ where: { userId: actor.id, companyId: actor.companyId }, select: { id: true } });
    where.clientId = mine?.id ?? 'sem-cadastro';
  }
  return where;
}

// Cria a cobrança (Pendente) de um atendimento concluído, se ainda não existir.
// Também é chamada automaticamente quando o atendimento é concluído (Etapa 7).
export async function ensurePayment(tx, companyId, appointment) {
  const existing = await tx.payment.findUnique({ where: { appointmentId: appointment.id } });
  if (existing) return existing;
  const dueCents = toCents(appointment.price);
  const payment = await tx.payment.create({
    data: {
      companyId,
      appointmentId: appointment.id,
      clientId: appointment.clientId,
      amountDue: fromCents(dueCents),
      paidAmount: '0.00',
      status: computePaymentStatus({ dueCents, receivedCents: 0, refundedCents: 0 }),
    },
  });
  await audit.record(
    { companyId, actorId: null, action: 'PAYMENT_CREATED', entity: 'Payment', entityId: payment.id, details: { appointmentId: appointment.id, amountDue: fromCents(dueCents) } },
    tx
  );
  return payment;
}

export async function list(actor, query) {
  const where = await scopeWhere(actor);
  if (query.status) where.status = query.status;
  if (query.appointmentId) where.appointmentId = query.appointmentId;
  // Filtro por cliente só vale se o escopo já não o definiu (o cliente não "fura" a restrição).
  if (query.clientId && !where.clientId) where.clientId = query.clientId;
  if (query.from || query.to) {
    where.appointment = { startsAt: { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lt: query.to } : {}) } };
  }

  const [total, rows] = await prisma.$transaction([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      select: paymentSelect,
      orderBy: [{ createdAt: query.order }, { id: 'asc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);
  return { data: rows.map((p) => paymentView(p, actor)), page: query.page, pageSize: query.pageSize, total };
}

async function readDetail(db, actor, id) {
  const scope = await scopeWhere(actor);
  const payment = await db.payment.findFirst({ where: { id, ...scope }, select: paymentSelect });
  if (!payment) throw new AppError(404, 'Pagamento não encontrado');
  const entries = await db.paymentEntry.findMany({
    where: { paymentId: id, companyId: actor.companyId },
    select: entrySelect,
    orderBy: [{ occurredAt: 'asc' }, { createdAt: 'asc' }],
  });
  return paymentView(payment, actor, entries);
}

export const getById = (actor, id) => readDetail(prisma, actor, id);

// Cria a cobrança de um atendimento concluído que ainda não tenha uma (ex.: concluído antes da Etapa 8).
export async function createForAppointment(actor, { appointmentId }) {
  const appointment = await prisma.appointment.findFirst({
    where: { id: appointmentId, companyId: actor.companyId },
    select: { id: true, clientId: true, price: true, status: true },
  });
  if (!appointment) throw new AppError(404, 'Agendamento não encontrado');
  if (appointment.status !== 'COMPLETED') throw new AppError(409, 'Só atendimentos concluídos podem ter pagamento');

  const payment = await prisma.$transaction(async (tx) => {
    if (await tx.payment.findUnique({ where: { appointmentId } })) {
      throw new AppError(409, 'Este agendamento já possui pagamento');
    }
    return ensurePayment(tx, actor.companyId, appointment);
  });
  return readDetail(prisma, actor, payment.id);
}

// Registra um recebimento ou estorno. Retorna { payment, duplicate }.
export async function registerEntry(actor, paymentId, { type, amount, method, occurredAt, note, idempotencyKey }) {
  const when = occurredAt ?? new Date();
  // Tolerância de 5 minutos para diferença entre relógios.
  if (when.getTime() > Date.now() + 5 * 60000) throw new AppError(400, 'A data do lançamento não pode estar no futuro');
  const amountCents = toCents(amount);

  return prisma.$transaction(async (tx) => {
    // Trava a cobrança: dois lançamentos simultâneos no mesmo pagamento são processados um de cada vez,
    // e o segundo já enxerga o saldo atualizado pelo primeiro.
    await tx.$queryRaw`SELECT id FROM "Payment" WHERE id = ${paymentId} AND "companyId" = ${actor.companyId} FOR UPDATE`;

    const payment = await tx.payment.findFirst({ where: { id: paymentId, companyId: actor.companyId }, select: { id: true, amountDue: true } });
    if (!payment) throw new AppError(404, 'Pagamento não encontrado');

    // Repetição da mesma requisição (mesma chave): devolve o resultado anterior sem lançar de novo.
    if (idempotencyKey) {
      const previous = await tx.paymentEntry.findUnique({
        where: { companyId_idempotencyKey: { companyId: actor.companyId, idempotencyKey } },
        select: { paymentId: true },
      });
      if (previous) {
        if (previous.paymentId !== paymentId) throw new AppError(409, 'Esta chave de idempotência já foi usada em outro pagamento');
        return { payment: await readDetail(tx, actor, paymentId), duplicate: true };
      }
    }

    const totals = await tx.paymentEntry.groupBy({ by: ['type'], where: { paymentId }, _sum: { amount: true } });
    const sumOf = (t) => {
      const row = totals.find((r) => r.type === t);
      return row?._sum.amount ? toCents(row._sum.amount) : 0;
    };
    const receivedCents = sumOf('RECEIPT');
    const refundedCents = sumOf('REFUND');
    const dueCents = toCents(payment.amountDue);

    const problem = checkEntry({ type, amountCents, dueCents, netCents: receivedCents - refundedCents });
    if (problem) throw new AppError(409, problem);

    const entry = await tx.paymentEntry.create({
      data: {
        companyId: actor.companyId,
        paymentId,
        type,
        amount: fromCents(amountCents),
        method,
        occurredAt: when,
        note,
        idempotencyKey,
        createdById: actor.id,
      },
    });

    const newReceived = receivedCents + (type === 'RECEIPT' ? amountCents : 0);
    const newRefunded = refundedCents + (type === 'REFUND' ? amountCents : 0);
    const status = computePaymentStatus({ dueCents, receivedCents: newReceived, refundedCents: newRefunded });
    await tx.payment.update({ where: { id: paymentId }, data: { paidAmount: fromCents(newReceived - newRefunded), status } });

    await audit.record(
      {
        companyId: actor.companyId,
        actorId: actor.id,
        action: type === 'RECEIPT' ? 'PAYMENT_RECEIPT_REGISTERED' : 'PAYMENT_REFUND_REGISTERED',
        entity: 'Payment',
        entityId: paymentId,
        details: { entryId: entry.id, amount: fromCents(amountCents), method, status },
      },
      tx
    );
    await notify.paymentEvent(tx, actor, paymentId, { type, amount: fromCents(amountCents) });
    return { payment: await readDetail(tx, actor, paymentId), duplicate: false };
  }, TX_OPTIONS);
}
