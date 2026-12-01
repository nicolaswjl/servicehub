import { prisma } from '../config/prisma.js';
import { fromCents, toCents } from '../utils/money.js';
import { resolvePeriod } from '../utils/period.js';
import { toCsv } from '../utils/csv.js';
import { AppError } from '../utils/AppError.js';
import { formatLocalDateTime as localDateTime } from '../utils/timezone.js';

// Limite de linhas por relatório: evita travar o servidor e abrir planilhas gigantes.
export const MAX_REPORT_ROWS = 10000;

const STATUS_PT = { SCHEDULED: 'Agendado', CONFIRMED: 'Confirmado', IN_PROGRESS: 'Em atendimento', COMPLETED: 'Concluído', CANCELLED: 'Cancelado', NO_SHOW: 'Faltou' };
const TYPE_PT = { RECEIPT: 'Recebimento', REFUND: 'Estorno' };
const METHOD_PT = { CASH: 'Dinheiro', PIX: 'Pix', CREDIT_CARD: 'Cartão de crédito', DEBIT_CARD: 'Cartão de débito', BANK_TRANSFER: 'Transferência', OTHER: 'Outro' };

async function companyTimezone(companyId) {
  return (await prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } })).timezone;
}

function assertSize(total) {
  if (total > MAX_REPORT_ROWS) {
    throw new AppError(400, `O relatório tem ${total} linhas (máximo ${MAX_REPORT_ROWS}). Reduza o período ou use filtros.`);
  }
}

// Todos os relatórios devolvem { filename, rows, csv() } e o controller decide JSON ou CSV.

export async function appointmentsReport(actor, query) {
  const { from, to } = resolvePeriod(query);
  const where = { companyId: actor.companyId, startsAt: { gte: from, lt: to } };
  for (const key of ['status', 'professionalId', 'serviceId', 'clientId']) if (query[key]) where[key] = query[key];

  assertSize(await prisma.appointment.count({ where }));
  const [tz, rows] = await Promise.all([
    companyTimezone(actor.companyId),
    prisma.appointment.findMany({
      where,
      select: {
        id: true,
        startsAt: true,
        status: true,
        price: true,
        durationMinutes: true,
        client: { select: { name: true } },
        service: { select: { name: true } },
        professional: { select: { user: { select: { name: true } } } },
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    }),
  ]);

  const data = rows.map((a) => ({
    id: a.id,
    startsAt: a.startsAt.toISOString(),
    startsAtLocal: localDateTime(a.startsAt, tz),
    client: a.client.name,
    professional: a.professional.user.name,
    service: a.service.name,
    status: a.status,
    durationMinutes: a.durationMinutes,
    price: a.price.toFixed(2),
  }));
  const totalCents = rows.filter((a) => a.status === 'COMPLETED').reduce((s, a) => s + toCents(a.price), 0);
  return {
    filename: 'agendamentos.csv',
    data,
    totals: { count: data.length, completedValue: fromCents(totalCents) },
    csv: () =>
      toCsv(
        [
          { header: 'Data e hora', value: (r) => r.startsAtLocal },
          { header: 'Cliente', value: (r) => r.client },
          { header: 'Profissional', value: (r) => r.professional },
          { header: 'Serviço', value: (r) => r.service },
          { header: 'Status', value: (r) => STATUS_PT[r.status] },
          { header: 'Duração (min)', value: (r) => r.durationMinutes },
          { header: 'Valor (R$)', value: (r) => r.price, money: true },
        ],
        data,
      ),
  };
}

export async function paymentsReport(actor, query) {
  const { from, to } = resolvePeriod(query);
  const where = { companyId: actor.companyId, occurredAt: { gte: from, lt: to } };
  if (query.type) where.type = query.type;
  if (query.method) where.method = query.method;

  assertSize(await prisma.paymentEntry.count({ where }));
  const [tz, rows] = await Promise.all([
    companyTimezone(actor.companyId),
    prisma.paymentEntry.findMany({
      where,
      select: {
        id: true,
        type: true,
        amount: true,
        method: true,
        occurredAt: true,
        payment: { select: { appointment: { select: { client: { select: { name: true } }, service: { select: { name: true } } } } } },
      },
      orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
    }),
  ]);

  const data = rows.map((e) => ({
    id: e.id,
    occurredAt: e.occurredAt.toISOString(),
    occurredAtLocal: localDateTime(e.occurredAt, tz),
    client: e.payment.appointment.client.name,
    service: e.payment.appointment.service.name,
    type: e.type,
    method: e.method,
    amount: e.amount.toFixed(2),
  }));
  const signed = rows.reduce((s, e) => s + (e.type === 'RECEIPT' ? 1 : -1) * toCents(e.amount), 0);
  return {
    filename: 'pagamentos.csv',
    data,
    totals: { count: data.length, net: fromCents(signed) },
    csv: () =>
      toCsv(
        [
          { header: 'Data e hora', value: (r) => r.occurredAtLocal },
          { header: 'Cliente', value: (r) => r.client },
          { header: 'Serviço', value: (r) => r.service },
          { header: 'Tipo', value: (r) => TYPE_PT[r.type] },
          { header: 'Forma de pagamento', value: (r) => METHOD_PT[r.method] },
          // Estorno sai com sinal negativo, para a soma da coluna na planilha dar o líquido.
          { header: 'Valor (R$)', value: (r) => (r.type === 'REFUND' ? `-${r.amount}` : r.amount), money: true },
        ],
        data,
      ),
  };
}

export async function expensesReport(actor, query) {
  const { from, to } = resolvePeriod(query);
  const where = { companyId: actor.companyId, voidedAt: null, incurredAt: { gte: from, lt: to } };
  if (query.category) where.category = { equals: query.category, mode: 'insensitive' };

  assertSize(await prisma.expense.count({ where }));
  const [tz, rows] = await Promise.all([
    companyTimezone(actor.companyId),
    prisma.expense.findMany({ where, orderBy: [{ incurredAt: 'asc' }, { id: 'asc' }] }),
  ]);

  const data = rows.map((e) => ({
    id: e.id,
    incurredAt: e.incurredAt.toISOString(),
    incurredAtLocal: localDateTime(e.incurredAt, tz),
    description: e.description,
    category: e.category,
    method: e.method,
    amount: e.amount.toFixed(2),
  }));
  const totalCents = rows.reduce((s, e) => s + toCents(e.amount), 0);
  return {
    filename: 'despesas.csv',
    data,
    totals: { count: data.length, total: fromCents(totalCents) },
    csv: () =>
      toCsv(
        [
          { header: 'Data e hora', value: (r) => r.incurredAtLocal },
          { header: 'Descrição', value: (r) => r.description },
          { header: 'Categoria', value: (r) => r.category },
          { header: 'Forma de pagamento', value: (r) => (r.method ? METHOD_PT[r.method] : '') },
          { header: 'Valor (R$)', value: (r) => r.amount, money: true },
        ],
        data,
      ),
  };
}
