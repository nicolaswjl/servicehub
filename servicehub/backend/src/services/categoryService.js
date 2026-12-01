import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import * as audit from './auditService.js';

const categorySelect = { id: true, companyId: true, name: true, active: true, createdAt: true, updatedAt: true };

const isAdmin = (actor) => actor.role === 'ADMIN';

// Administrador vê todas (com filtro opcional); os demais perfis só veem as ativas.
export async function list(actor, { active }) {
  const where = { companyId: actor.companyId };
  if (isAdmin(actor)) {
    if (active) where.active = active === 'true';
  } else {
    where.active = true;
  }
  const data = await prisma.serviceCategory.findMany({ where, select: categorySelect, orderBy: { name: 'asc' } });
  return { data };
}

// Compara nomes sem diferenciar maiúsculas de minúsculas ("Cabelo" e "cabelo" são iguais).
async function nameTaken(companyId, name, ignoreId) {
  const found = await prisma.serviceCategory.findFirst({
    where: { companyId, name: { equals: name, mode: 'insensitive' }, ...(ignoreId ? { id: { not: ignoreId } } : {}) },
    select: { id: true },
  });
  return Boolean(found);
}

export async function create(actor, { name }) {
  if (await nameTaken(actor.companyId, name)) throw new AppError(409, 'Já existe uma categoria com este nome');
  return prisma.$transaction(async (tx) => {
    const category = await tx.serviceCategory.create({ data: { companyId: actor.companyId, name }, select: categorySelect });
    await audit.record(
      { companyId: actor.companyId, actorId: actor.id, action: 'CATEGORY_CREATED', entity: 'ServiceCategory', entityId: category.id, details: { name } },
      tx
    );
    return category;
  });
}

export async function update(actor, id, changes) {
  const target = await prisma.serviceCategory.findFirst({ where: { id, companyId: actor.companyId }, select: categorySelect });
  if (!target) throw new AppError(404, 'Categoria não encontrada');
  if (changes.name !== undefined && (await nameTaken(actor.companyId, changes.name, id))) {
    throw new AppError(409, 'Já existe uma categoria com este nome');
  }

  return prisma.$transaction(async (tx) => {
    await tx.serviceCategory.updateMany({ where: { id, companyId: actor.companyId }, data: changes });
    await audit.record(
      { companyId: actor.companyId, actorId: actor.id, action: 'CATEGORY_UPDATED', entity: 'ServiceCategory', entityId: id, details: { changes } },
      tx
    );
    return tx.serviceCategory.findFirst({ where: { id, companyId: actor.companyId }, select: categorySelect });
  });
}
