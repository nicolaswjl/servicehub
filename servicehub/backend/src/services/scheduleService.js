import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { BLOCKING_STATUSES } from '../utils/schedule.js';
import { minutesToTime, timeToMinutes } from '../utils/timezone.js';
import * as audit from './auditService.js';

const TX_OPTIONS = { maxWait: 10000, timeout: 20000 };

async function findProfessional(actor, professionalId) {
  const professional = await prisma.professional.findFirst({
    where: { id: professionalId, companyId: actor.companyId },
    select: { id: true, userId: true },
  });
  if (!professional) throw new AppError(404, 'Profissional não encontrado');
  return professional;
}

// Administrador vê tudo; o profissional vê apenas a própria agenda; os demais não veem.
function assertCanView(actor, professional) {
  if (actor.role === 'ADMIN') return;
  if (actor.role === 'PROFESSIONAL' && professional.userId === actor.id) return;
  throw new AppError(403, 'Você não tem permissão para esta ação');
}

// ---------- Horários de trabalho ----------

const dayView = (d) => ({
  weekday: d.weekday,
  start: minutesToTime(d.startMinute),
  end: minutesToTime(d.endMinute),
  breakStart: d.breakStartMinute == null ? null : minutesToTime(d.breakStartMinute),
  breakEnd: d.breakEndMinute == null ? null : minutesToTime(d.breakEndMinute),
});

async function readWorkingHours(client, companyId, professionalId) {
  const rows = await client.workingHours.findMany({ where: { companyId, professionalId }, orderBy: { weekday: 'asc' } });
  return { days: rows.map(dayView) };
}

export async function getWorkingHours(actor, professionalId) {
  const professional = await findProfessional(actor, professionalId);
  assertCanView(actor, professional);
  return readWorkingHours(prisma, actor.companyId, professionalId);
}

// Substitui o expediente semanal inteiro. Dias que não estiverem na lista ficam sem atendimento.
export async function setWorkingHours(actor, professionalId, days) {
  await findProfessional(actor, professionalId);
  return prisma.$transaction(async (tx) => {
    await tx.workingHours.deleteMany({ where: { companyId: actor.companyId, professionalId } });
    if (days.length > 0) {
      await tx.workingHours.createMany({
        data: days.map((d) => ({
          companyId: actor.companyId,
          professionalId,
          weekday: d.weekday,
          startMinute: timeToMinutes(d.start),
          endMinute: timeToMinutes(d.end),
          breakStartMinute: d.breakStart ? timeToMinutes(d.breakStart) : null,
          breakEndMinute: d.breakEnd ? timeToMinutes(d.breakEnd) : null,
        })),
      });
    }
    await audit.record(
      { companyId: actor.companyId, actorId: actor.id, action: 'WORKING_HOURS_CHANGED', entity: 'Professional', entityId: professionalId, details: { days } },
      tx
    );
    return readWorkingHours(tx, actor.companyId, professionalId);
  });
}

// ---------- Bloqueios de horário ----------

const blockSelect = { id: true, professionalId: true, startsAt: true, endsAt: true, reason: true, createdAt: true };

export async function listBlocked(actor, professionalId, { from, to }) {
  const professional = await findProfessional(actor, professionalId);
  assertCanView(actor, professional);
  const where = { companyId: actor.companyId, professionalId };
  if (from) where.endsAt = { gt: from };
  if (to) where.startsAt = { lt: to };
  const data = await prisma.blockedTime.findMany({ where, select: blockSelect, orderBy: { startsAt: 'asc' }, take: 200 });
  return { data };
}

export async function createBlocked(actor, professionalId, { startsAt, endsAt, reason }) {
  await findProfessional(actor, professionalId);
  if (endsAt.getTime() <= Date.now()) throw new AppError(400, 'O bloqueio não pode estar totalmente no passado');

  return prisma.$transaction(async (tx) => {
    // Trava o profissional: ninguém agenda com ele enquanto verificamos os conflitos.
    await tx.$queryRaw`SELECT id FROM "Professional" WHERE id = ${professionalId} AND "companyId" = ${actor.companyId} FOR UPDATE`;

    const conflicts = await tx.appointment.count({
      where: {
        companyId: actor.companyId,
        professionalId,
        status: { in: BLOCKING_STATUSES },
        startsAt: { lt: endsAt },
        endsAt: { gt: startsAt },
      },
    });
    if (conflicts > 0) {
      throw new AppError(409, `Existem ${conflicts} agendamento(s) neste período. Remarque ou cancele antes de bloquear.`);
    }

    const block = await tx.blockedTime.create({
      data: { companyId: actor.companyId, professionalId, startsAt, endsAt, reason },
      select: blockSelect,
    });
    await audit.record(
      {
        companyId: actor.companyId,
        actorId: actor.id,
        action: 'BLOCKED_TIME_CREATED',
        entity: 'BlockedTime',
        entityId: block.id,
        details: { professionalId, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() },
      },
      tx
    );
    return block;
  }, TX_OPTIONS);
}

export async function deleteBlocked(actor, professionalId, blockId) {
  await findProfessional(actor, professionalId);
  await prisma.$transaction(async (tx) => {
    const result = await tx.blockedTime.deleteMany({ where: { id: blockId, professionalId, companyId: actor.companyId } });
    if (result.count === 0) throw new AppError(404, 'Bloqueio não encontrado');
    await audit.record(
      { companyId: actor.companyId, actorId: actor.id, action: 'BLOCKED_TIME_DELETED', entity: 'BlockedTime', entityId: blockId, details: { professionalId } },
      tx
    );
  });
}
