import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { buildSeries, listBuckets, mergeMovements } from '../utils/series.js';
import { fromCents, toCents } from '../utils/money.js';
import { resolvePeriod } from '../utils/period.js';

const centsOf = (decimal) => (decimal ? toCents(decimal) : 0);

// Resumo financeiro do período (regime de CAIXA: conta o dia em que o dinheiro entrou ou saiu).
//  - receita recebida = recebimentos - estornos (lançamentos com occurredAt no período);
//  - despesas = despesas NÃO anuladas com incurredAt no período;
//  - lucro estimado = receita recebida - despesas;
//  - a receber = o que falta receber dos atendimentos DO período (Pendente/Parcial).
//    Valor a receber NÃO é receita: só vira receita quando for efetivamente recebido.
export async function summary(actor, query) {
  const { from, to } = resolvePeriod(query);
  const companyId = actor.companyId;
  const occurred = { gte: from, lt: to };

  const [entries, expenses, receivable] = await Promise.all([
    prisma.paymentEntry.groupBy({ by: ['type', 'method'], where: { companyId, occurredAt: occurred }, _sum: { amount: true } }),
    prisma.expense.groupBy({ by: ['category'], where: { companyId, voidedAt: null, incurredAt: occurred }, _sum: { amount: true } }),
    prisma.payment.aggregate({
      where: { companyId, status: { in: ['PENDING', 'PARTIAL'] }, appointment: { startsAt: occurred } },
      _sum: { amountDue: true, paidAmount: true },
    }),
  ]);

  let receiptsCents = 0;
  let refundsCents = 0;
  const methods = new Map();
  for (const row of entries) {
    const cents = centsOf(row._sum.amount);
    const m = methods.get(row.method) ?? { method: row.method, receivedCents: 0, refundedCents: 0 };
    if (row.type === 'RECEIPT') {
      receiptsCents += cents;
      m.receivedCents += cents;
    } else {
      refundsCents += cents;
      m.refundedCents += cents;
    }
    methods.set(row.method, m);
  }

  const expensesByCategory = expenses
    .map((row) => ({ category: row.category, totalCents: centsOf(row._sum.amount) }))
    .sort((a, b) => b.totalCents - a.totalCents);
  const expensesCents = expensesByCategory.reduce((sum, c) => sum + c.totalCents, 0);

  const revenueCents = receiptsCents - refundsCents;

  return {
    period: { from: from.toISOString(), to: to.toISOString() },
    receipts: fromCents(receiptsCents),
    refunds: fromCents(refundsCents),
    revenue: fromCents(revenueCents),
    expenses: fromCents(expensesCents),
    estimatedProfit: fromCents(revenueCents - expensesCents),
    receivable: fromCents(centsOf(receivable._sum.amountDue) - centsOf(receivable._sum.paidAmount)),
    byMethod: [...methods.values()]
      .map((m) => ({
        method: m.method,
        received: fromCents(m.receivedCents),
        refunded: fromCents(m.refundedCents),
        net: fromCents(m.receivedCents - m.refundedCents),
      }))
      .sort((a, b) => a.method.localeCompare(b.method)),
    expensesByCategory: expensesByCategory.map((c) => ({ category: c.category, total: fromCents(c.totalCents) })),
  };
}

// Histórico financeiro: todos os lançamentos (recebimentos e estornos), do mais recente ao mais antigo.
export async function listEntries(actor, query) {
  const where = { companyId: actor.companyId };
  if (query.type) where.type = query.type;
  if (query.method) where.method = query.method;
  if (query.from || query.to) {
    where.occurredAt = { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lt: query.to } : {}) };
  }

  const [total, rows] = await prisma.$transaction([
    prisma.paymentEntry.count({ where }),
    prisma.paymentEntry.findMany({
      where,
      select: {
        id: true,
        type: true,
        amount: true,
        method: true,
        occurredAt: true,
        note: true,
        createdAt: true,
        createdBy: { select: { id: true, name: true } },
        payment: {
          select: {
            id: true,
            status: true,
            appointment: { select: { id: true, service: { select: { id: true, name: true } }, client: { select: { id: true, name: true } } } },
          },
        },
      },
      orderBy: [{ occurredAt: query.order }, { id: 'asc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);
  return {
    data: rows.map((e) => ({ ...e, amount: e.amount.toFixed(2) })),
    page: query.page,
    pageSize: query.pageSize,
    total,
  };
}

// Série para os gráficos: por dia ou por mês, no fuso da empresa, com zeros nos períodos sem movimento.
// Regime de caixa (igual ao resumo): recebimentos/estornos pela data do lançamento; despesas pela data da despesa.
export async function timeseries(actor, query) {
  const { from, to } = resolvePeriod(query);
  const companyId = actor.companyId;
  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
  const tz = company.timezone;
  // A unidade vem de uma lista fixa (nunca do texto do usuário), por isso pode entrar direto no SQL.
  const unit = query.granularity === 'month' ? Prisma.sql`'month'` : Prisma.sql`'day'`;

  const [entryRows, expenseRows] = await Promise.all([
    prisma.$queryRaw`
      SELECT to_char(date_trunc(${unit}, ("occurredAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}), 'YYYY-MM-DD') AS bucket,
             COALESCE(SUM(amount) FILTER (WHERE type = 'RECEIPT'), 0)::text AS received,
             COALESCE(SUM(amount) FILTER (WHERE type = 'REFUND'), 0)::text AS refunded
      FROM "PaymentEntry"
      WHERE "companyId" = ${companyId} AND "occurredAt" >= ${from} AND "occurredAt" < ${to}
      GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw`
      SELECT to_char(date_trunc(${unit}, ("incurredAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}), 'YYYY-MM-DD') AS bucket,
             COALESCE(SUM(amount), 0)::text AS total
      FROM "Expense"
      WHERE "companyId" = ${companyId} AND "voidedAt" IS NULL AND "incurredAt" >= ${from} AND "incurredAt" < ${to}
      GROUP BY 1 ORDER BY 1`,
  ]);

  const buckets = listBuckets(from, to, tz, query.granularity);
  return {
    period: { from: from.toISOString(), to: to.toISOString(), timezone: tz },
    granularity: query.granularity,
    points: buildSeries({ buckets, entryRows, expenseRows }),
  };
}

const MAX_MOVEMENTS_WINDOW = 5000;

// Histórico único: recebimentos, estornos e despesas juntos, do mais recente ao mais antigo (ou o contrário).
// Cada fonte traz no máximo (página x tamanho) linhas; juntamos, ordenamos e recortamos a página.
export async function movements(actor, query) {
  const { page, pageSize, kind, order } = query;
  const window = page * pageSize;
  if (window > MAX_MOVEMENTS_WINDOW) throw new AppError(400, 'Página muito distante. Use um período menor.');

  const companyId = actor.companyId;
  const entryWhere = { companyId };
  const expenseWhere = { companyId, voidedAt: null };
  if (query.from || query.to) {
    entryWhere.occurredAt = { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lt: query.to } : {}) };
    expenseWhere.incurredAt = { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lt: query.to } : {}) };
  }
  if (kind === 'receipts') entryWhere.type = 'RECEIPT';
  if (kind === 'refunds') entryWhere.type = 'REFUND';
  const withEntries = kind !== 'expenses';
  const withExpenses = kind === 'all' || kind === 'expenses';

  const [entryCount, entryRows, expenseCount, expenseRows] = await Promise.all([
    withEntries ? prisma.paymentEntry.count({ where: entryWhere }) : 0,
    withEntries
      ? prisma.paymentEntry.findMany({
          where: entryWhere,
          select: {
            id: true,
            type: true,
            amount: true,
            method: true,
            occurredAt: true,
            note: true,
            paymentId: true,
            payment: { select: { appointment: { select: { service: { select: { name: true } }, client: { select: { name: true } } } } } },
          },
          orderBy: [{ occurredAt: order }, { id: 'asc' }],
          take: window,
        })
      : [],
    withExpenses ? prisma.expense.count({ where: expenseWhere }) : 0,
    withExpenses
      ? prisma.expense.findMany({
          where: expenseWhere,
          select: { id: true, description: true, category: true, amount: true, method: true, incurredAt: true, note: true },
          orderBy: [{ incurredAt: order }, { id: 'asc' }],
          take: window,
        })
      : [],
  ]);

  const entries = entryRows.map((e) => {
    const appointment = e.payment?.appointment;
    return {
      id: `entry-${e.id}`,
      kind: e.type, // RECEIPT | REFUND
      direction: e.type === 'RECEIPT' ? 'IN' : 'OUT',
      date: e.occurredAt,
      description: [appointment?.service?.name, appointment?.client?.name].filter(Boolean).join(' — ') || 'Pagamento',
      category: null,
      method: e.method,
      amount: e.amount.toFixed(2),
      note: e.note,
      paymentId: e.paymentId,
    };
  });
  const expenses = expenseRows.map((x) => ({
    id: `expense-${x.id}`,
    kind: 'EXPENSE',
    direction: 'OUT',
    date: x.incurredAt,
    description: x.description,
    category: x.category,
    method: x.method,
    amount: x.amount.toFixed(2),
    note: x.note,
    paymentId: null,
  }));

  return {
    data: mergeMovements(entries, expenses, { order, page, pageSize }),
    page,
    pageSize,
    total: entryCount + expenseCount,
  };
}

// Categorias de despesa já usadas (mais usadas primeiro). Serve de sugestão no cadastro de despesas.
export async function categories(actor) {
  const rows = await prisma.expense.groupBy({
    by: ['category'],
    where: { companyId: actor.companyId, voidedAt: null },
    _count: { _all: true },
    orderBy: { _count: { category: 'desc' } },
  });
  return { data: rows.map((r) => ({ category: r.category, count: r._count._all })) };
}
