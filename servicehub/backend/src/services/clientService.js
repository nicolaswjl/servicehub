import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { ensureProfile } from './profileService.js';
import * as audit from './auditService.js';

const clientSelect = {
  id: true,
  companyId: true,
  userId: true,
  name: true,
  email: true,
  phone: true,
  active: true,
  createdAt: true,
  updatedAt: true,
};

// Toda consulta recebe companyId (vindo do token) no "where".
export async function list(companyId, { page, pageSize, search, active }) {
  const where = { companyId };
  if (active) where.active = active === 'true';
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
      { phone: { contains: search } },
    ];
  }

  const [total, data] = await prisma.$transaction([
    prisma.client.count({ where }),
    prisma.client.findMany({
      where,
      select: clientSelect,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return { data, page, pageSize, total };
}

export async function getById(companyId, id) {
  const client = await prisma.client.findFirst({ where: { id, companyId }, select: clientSelect });
  if (!client) throw new AppError(404, 'Cliente não encontrado');
  return client;
}

export async function create(actor, { name, email, phone }) {
  try {
    return await prisma.$transaction(async (tx) => {
      const client = await tx.client.create({
        data: { companyId: actor.companyId, name, email, phone },
        select: clientSelect,
      });
      await audit.record(
        { companyId: actor.companyId, actorId: actor.id, action: 'CLIENT_CREATED', entity: 'Client', entityId: client.id },
        tx
      );
      return client;
    });
  } catch (error) {
    if (error?.code === 'P2002') throw new AppError(409, 'E-mail já cadastrado nesta empresa');
    throw error;
  }
}

export async function update(actor, id, changes) {
  const target = await prisma.client.findFirst({ where: { id, companyId: actor.companyId }, select: clientSelect });
  if (!target) throw new AppError(404, 'Cliente não encontrado');

  // O e-mail de um cliente com conta é o e-mail de login; não é alterado por aqui.
  if (target.userId && changes.email !== undefined && changes.email !== target.email) {
    throw new AppError(409, 'Cliente com conta de acesso: o e-mail não pode ser alterado por aqui');
  }

  try {
    return await prisma.$transaction(async (tx) => {
      await tx.client.updateMany({ where: { id, companyId: actor.companyId }, data: changes });

      // Mantém a conta de acesso coerente com o cadastro.
      if (target.userId) {
        const userChanges = {};
        if (changes.name !== undefined) userChanges.name = changes.name;
        if (changes.active !== undefined) userChanges.active = changes.active;
        if (Object.keys(userChanges).length > 0) {
          await tx.user.updateMany({ where: { id: target.userId, companyId: actor.companyId }, data: userChanges });
        }
        if (changes.active === false) {
          await tx.session.updateMany({ where: { userId: target.userId, revokedAt: null }, data: { revokedAt: new Date() } });
        }
      }

      await audit.record(
        { companyId: actor.companyId, actorId: actor.id, action: 'CLIENT_UPDATED', entity: 'Client', entityId: id, details: { changes } },
        tx
      );
      return tx.client.findFirst({ where: { id, companyId: actor.companyId }, select: clientSelect });
    });
  } catch (error) {
    if (error?.code === 'P2002') throw new AppError(409, 'E-mail já cadastrado nesta empresa');
    throw error;
  }
}

// ---- Autoatendimento do próprio cliente (/clients/me) ----

async function findMine(user) {
  // Cria o cadastro se for um usuário antigo (anterior à Etapa 4) que ainda não tenha.
  await ensureProfile(prisma, user);
  const client = await prisma.client.findFirst({
    where: { userId: user.id, companyId: user.companyId },
    select: clientSelect,
  });
  if (!client) throw new AppError(404, 'Cadastro de cliente não encontrado');
  return client;
}

export const getMine = (user) => findMine(user);

export async function updateMine(user, changes) {
  const mine = await findMine(user);
  return prisma.$transaction(async (tx) => {
    await tx.client.updateMany({ where: { id: mine.id, companyId: user.companyId }, data: changes });
    if (changes.name !== undefined) {
      await tx.user.updateMany({ where: { id: user.id, companyId: user.companyId }, data: { name: changes.name } });
    }
    await audit.record(
      { companyId: user.companyId, actorId: user.id, action: 'CLIENT_UPDATED', entity: 'Client', entityId: mine.id, details: { changes, self: true } },
      tx
    );
    return tx.client.findFirst({ where: { id: mine.id, companyId: user.companyId }, select: clientSelect });
  });
}
