import bcrypt from 'bcrypt';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { ensureProfile } from './profileService.js';
import * as audit from './auditService.js';

const professionalSelect = {
  id: true,
  companyId: true,
  userId: true,
  specialty: true,
  active: true,
  createdAt: true,
  updatedAt: true,
  user: { select: { name: true, email: true } },
};

// Visão completa (administrador e o próprio profissional).
const adminView = (p) => ({
  id: p.id,
  companyId: p.companyId,
  userId: p.userId,
  name: p.user.name,
  email: p.user.email,
  specialty: p.specialty,
  active: p.active,
  createdAt: p.createdAt,
  updatedAt: p.updatedAt,
});

// Visão pública (clientes e outros perfis): sem e-mail e sem ids internos de usuário.
const publicView = (p) => ({ id: p.id, name: p.user.name, specialty: p.specialty });

const isAdmin = (actor) => actor.role === 'ADMIN';

export async function list(actor, { page, pageSize, search, active, specialty }) {
  const where = { companyId: actor.companyId };

  if (isAdmin(actor)) {
    if (active) where.active = active === 'true';
  } else {
    // Quem não é administrador só enxerga profissionais ativos.
    where.active = true;
  }

  if (specialty) where.specialty = { equals: specialty, mode: 'insensitive' };

  if (search) {
    where.OR = [
      { specialty: { contains: search, mode: 'insensitive' } },
      { user: { name: { contains: search, mode: 'insensitive' } } },
    ];
    // Buscar por e-mail é permitido só para o administrador (e-mail é dado privado).
    if (isAdmin(actor)) where.OR.push({ user: { email: { contains: search, mode: 'insensitive' } } });
  }

  const [total, rows] = await prisma.$transaction([
    prisma.professional.count({ where }),
    prisma.professional.findMany({
      where,
      select: professionalSelect,
      orderBy: [{ user: { name: 'asc' } }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return { data: rows.map(isAdmin(actor) ? adminView : publicView), page, pageSize, total };
}

// Especialidades cadastradas (para o filtro da tela). Quem não é administrador só vê as de profissionais ativos.
export async function listSpecialties(actor) {
  const where = { companyId: actor.companyId, specialty: { not: null } };
  if (!isAdmin(actor)) where.active = true;
  const rows = await prisma.professional.groupBy({ by: ['specialty'], where, orderBy: { specialty: 'asc' } });
  return { data: rows.map((r) => r.specialty) };
}

export async function getById(actor, id) {
  const where = { id, companyId: actor.companyId };
  if (!isAdmin(actor)) where.active = true;

  const professional = await prisma.professional.findFirst({ where, select: professionalSelect });
  if (!professional) throw new AppError(404, 'Profissional não encontrado');
  return isAdmin(actor) ? adminView(professional) : publicView(professional);
}

export async function getMine(actor) {
  await ensureProfile(prisma, actor);
  const professional = await prisma.professional.findFirst({
    where: { userId: actor.id, companyId: actor.companyId },
    select: professionalSelect,
  });
  if (!professional) throw new AppError(404, 'Cadastro de profissional não encontrado');
  return adminView(professional);
}

// Cria a conta de acesso (User) e o cadastro de profissional na mesma transação.
export async function create(actor, { name, email, password, specialty }) {
  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { companyId: actor.companyId, name, email, passwordHash, role: 'PROFESSIONAL' },
      });
      const professional = await tx.professional.create({
        data: { companyId: actor.companyId, userId: user.id, specialty },
        select: professionalSelect,
      });
      await audit.record(
        { companyId: actor.companyId, actorId: actor.id, action: 'USER_CREATED', entity: 'User', entityId: user.id, details: { role: 'PROFESSIONAL' } },
        tx
      );
      await audit.record(
        { companyId: actor.companyId, actorId: actor.id, action: 'PROFESSIONAL_CREATED', entity: 'Professional', entityId: professional.id },
        tx
      );
      return adminView(professional);
    });
  } catch (error) {
    if (error?.code === 'P2002') throw new AppError(409, 'E-mail já cadastrado nesta empresa');
    throw error;
  }
}

export async function update(actor, id, changes) {
  const target = await prisma.professional.findFirst({
    where: { id, companyId: actor.companyId },
    select: professionalSelect,
  });
  if (!target) throw new AppError(404, 'Profissional não encontrado');

  return prisma.$transaction(async (tx) => {
    const professionalChanges = {};
    if (changes.specialty !== undefined) professionalChanges.specialty = changes.specialty;
    if (changes.active !== undefined) professionalChanges.active = changes.active;
    if (Object.keys(professionalChanges).length > 0) {
      await tx.professional.updateMany({ where: { id, companyId: actor.companyId }, data: professionalChanges });
    }

    // Nome e status de acesso ficam na conta (User).
    const userChanges = {};
    if (changes.name !== undefined) userChanges.name = changes.name;
    if (changes.active !== undefined) userChanges.active = changes.active;
    if (Object.keys(userChanges).length > 0) {
      await tx.user.updateMany({ where: { id: target.userId, companyId: actor.companyId }, data: userChanges });
    }
    // Profissional desativado perde as sessões abertas.
    if (changes.active === false) {
      await tx.session.updateMany({ where: { userId: target.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    }

    await audit.record(
      { companyId: actor.companyId, actorId: actor.id, action: 'PROFESSIONAL_UPDATED', entity: 'Professional', entityId: id, details: { changes } },
      tx
    );
    const updated = await tx.professional.findFirst({ where: { id, companyId: actor.companyId }, select: professionalSelect });
    return adminView(updated);
  });
}
