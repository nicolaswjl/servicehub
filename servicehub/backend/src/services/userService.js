import bcrypt from 'bcrypt';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import * as audit from './auditService.js';
import { ensureProfile, syncProfileOnRoleChange } from './profileService.js';

// Lista de campos que podem sair. Nunca inclui passwordHash.
const userSelect = {
  id: true,
  companyId: true,
  name: true,
  email: true,
  role: true,
  active: true,
  createdAt: true,
  updatedAt: true,
};

// REGRA DE OURO do isolamento: toda consulta recebe companyId (vindo do token) no "where".
export async function list(companyId, { page, pageSize, search, role, active }) {
  const where = { companyId };
  if (role) where.role = role;
  if (active) where.active = active === 'true';
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { email: { contains: search, mode: 'insensitive' } },
    ];
  }

  const [total, data] = await prisma.$transaction([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      select: userSelect,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return { data, page, pageSize, total };
}

export async function getById(companyId, id) {
  // findFirst com id + companyId: usuário de outra empresa aparece como "não encontrado".
  const user = await prisma.user.findFirst({ where: { id, companyId }, select: userSelect });
  if (!user) throw new AppError(404, 'Usuário não encontrado');
  return user;
}

export async function create(actor, { name, email, password, role }) {
  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { companyId: actor.companyId, name, email, passwordHash, role },
        select: userSelect,
      });
      await ensureProfile(tx, user);
      await audit.record(
        { companyId: actor.companyId, actorId: actor.id, action: 'USER_CREATED', entity: 'User', entityId: user.id, details: { role } },
        tx
      );
      return user;
    });
  } catch (error) {
    if (error?.code === 'P2002') throw new AppError(409, 'E-mail já cadastrado nesta empresa');
    throw error;
  }
}

export async function update(actor, id, changes) {
  const target = await prisma.user.findFirst({ where: { id, companyId: actor.companyId }, select: userSelect });
  if (!target) throw new AppError(404, 'Usuário não encontrado');

  // Evita que o administrador se tranque para fora do sistema.
  if (id === actor.id && (changes.role !== undefined || changes.active !== undefined)) {
    throw new AppError(409, 'Você não pode alterar seu próprio perfil ou status');
  }

  return prisma.$transaction(async (tx) => {
    // updateMany com companyId garante o isolamento mesmo na escrita.
    await tx.user.updateMany({ where: { id, companyId: actor.companyId }, data: changes });

    // Troca de perfil: desativa o cadastro antigo e cria/reativa o novo.
    if (changes.role !== undefined && changes.role !== target.role) {
      await syncProfileOnRoleChange(tx, { ...target, role: changes.role }, target.role);
    }

    if (changes.role !== undefined && changes.role !== target.role) {
      await audit.record(
        { companyId: actor.companyId, actorId: actor.id, action: 'USER_ROLE_CHANGED', entity: 'User', entityId: id, details: { from: target.role, to: changes.role } },
        tx
      );
    }
    await audit.record(
      { companyId: actor.companyId, actorId: actor.id, action: 'USER_UPDATED', entity: 'User', entityId: id, details: { changes } },
      tx
    );

    // Ativar/desativar o usuário também ativa/desativa o cadastro dele (profissional ou cliente).
    // Sem isso, um profissional desativado continuaria aparecendo para agendamento.
    if (changes.active !== undefined) {
      const roleNow = changes.role ?? target.role;
      if (roleNow === 'PROFESSIONAL') await tx.professional.updateMany({ where: { userId: id, companyId: actor.companyId }, data: { active: changes.active } });
      if (roleNow === 'CLIENT') await tx.client.updateMany({ where: { userId: id, companyId: actor.companyId }, data: { active: changes.active } });
    }

    // Desativado: derruba as sessões abertas dele.
    if (changes.active === false) {
      await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }

    return tx.user.findFirst({ where: { id, companyId: actor.companyId }, select: userSelect });
  });
}

// Administrador define uma senha nova para outro usuário da empresa e encerra as sessões dele.
export async function resetPassword(actor, id, { newPassword }) {
  if (id === actor.id) throw new AppError(409, 'Para trocar a sua própria senha use /auth/change-password');
  const target = await prisma.user.findFirst({ where: { id, companyId: actor.companyId }, select: { id: true } });
  if (!target) throw new AppError(404, 'Usuário não encontrado');
  const passwordHash = await bcrypt.hash(newPassword, env.bcryptRounds);

  await prisma.$transaction(async (tx) => {
    await tx.user.updateMany({ where: { id, companyId: actor.companyId }, data: { passwordHash } });
    await tx.session.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit.record({ companyId: actor.companyId, actorId: actor.id, action: 'CREDENTIALS_RESET', entity: 'User', entityId: id }, tx);
  });
}
