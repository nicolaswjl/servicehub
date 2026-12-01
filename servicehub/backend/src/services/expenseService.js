import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { fromCents, toCents } from '../utils/money.js';
import * as audit from './auditService.js';

const expenseSelect = {
  id: true,
  description: true,
  category: true,
  amount: true,
  incurredAt: true,
  method: true,
  note: true,
  voidedAt: true,
  voidReason: true,
  createdAt: true,
  updatedAt: true,
  createdBy: { select: { id: true, name: true } },
};

const view = (e) => ({ ...e, amount: e.amount.toFixed(2) });

export async function list(actor, query) {
  const where = { companyId: actor.companyId };
  if (query.includeVoided !== 'true') where.voidedAt = null;
  if (query.category) where.category = { equals: query.category, mode: 'insensitive' };
  if (query.from || query.to) {
    where.incurredAt = { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lt: query.to } : {}) };
  }

  const [total, rows] = await prisma.$transaction([
    prisma.expense.count({ where }),
    prisma.expense.findMany({
      where,
      select: expenseSelect,
      orderBy: [{ incurredAt: query.order }, { id: 'asc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);
  return { data: rows.map(view), page: query.page, pageSize: query.pageSize, total };
}

async function find(db, actor, id) {
  const expense = await db.expense.findFirst({ where: { id, companyId: actor.companyId }, select: expenseSelect });
  if (!expense) throw new AppError(404, 'Despesa não encontrada');
  return expense;
}

export const getById = async (actor, id) => view(await find(prisma, actor, id));

export async function create(actor, { description, category, amount, incurredAt, method, note }) {
  return prisma.$transaction(async (tx) => {
    const expense = await tx.expense.create({
      data: {
        companyId: actor.companyId,
        description,
        category,
        amount: fromCents(toCents(amount)),
        incurredAt: incurredAt ?? new Date(),
        method,
        note,
        createdById: actor.id,
      },
      select: expenseSelect,
    });
    await audit.record(
      { companyId: actor.companyId, actorId: actor.id, action: 'EXPENSE_CREATED', entity: 'Expense', entityId: expense.id, details: { category, amount: expense.amount.toFixed(2) } },
      tx
    );
    return view(expense);
  });
}

// Editar não apaga o passado: a auditoria guarda o valor e a categoria ANTERIORES.
export async function update(actor, id, changes) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Expense" WHERE id = ${id} AND "companyId" = ${actor.companyId} FOR UPDATE`;
    const current = await find(tx, actor, id);
    if (current.voidedAt) throw new AppError(409, 'Despesa anulada não pode ser editada');

    const data = { ...changes };
    if (changes.amount !== undefined) data.amount = fromCents(toCents(changes.amount));
    await tx.expense.updateMany({ where: { id, companyId: actor.companyId }, data });

    await audit.record(
      {
        companyId: actor.companyId,
        actorId: actor.id,
        action: 'EXPENSE_UPDATED',
        entity: 'Expense',
        entityId: id,
        details: { changes: Object.keys(changes), previous: { amount: current.amount.toFixed(2), category: current.category, incurredAt: current.incurredAt.toISOString() } },
      },
      tx
    );
    return view(await find(tx, actor, id));
  });
}

// Anular em vez de apagar: a despesa sai dos totais, mas fica no histórico.
export async function voidExpense(actor, id, { reason }) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Expense" WHERE id = ${id} AND "companyId" = ${actor.companyId} FOR UPDATE`;
    const current = await find(tx, actor, id);
    if (current.voidedAt) throw new AppError(409, 'Esta despesa já foi anulada');

    await tx.expense.updateMany({ where: { id, companyId: actor.companyId }, data: { voidedAt: new Date(), voidReason: reason } });
    await audit.record(
      { companyId: actor.companyId, actorId: actor.id, action: 'EXPENSE_VOIDED', entity: 'Expense', entityId: id, details: { reason, amount: current.amount.toFixed(2) } },
      tx
    );
    return view(await find(tx, actor, id));
  });
}
