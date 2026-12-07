import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { resolvePeriod } from '../utils/period.js';
import { addDays, getZonedParts, toDateString, zonedTimeToUtc } from '../utils/timezone.js';
import { buildProfessionalMetrics } from '../utils/professionalMetrics.js';

const MAX_DURATION_SAMPLES = 5000;

const STATUSES = ['SCHEDULED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];

// Percentual com 1 casa decimal; null quando não há base de cálculo.
const percent = (part, whole) => (whole === 0 ? null : Math.round((part / whole) * 1000) / 10);

// Indicadores individuais de um profissional. O período filtra pelo horário MARCADO (startsAt).
// Padrão: últimos 30 dias até agora.
export async function professionalIndicators(actor, professionalId, { from, to }) {
  const professional = await prisma.professional.findFirst({
    where: { id: professionalId, companyId: actor.companyId },
    select: { id: true, userId: true },
  });
  if (!professional) throw new AppError(404, 'Profissional não encontrado');
  // Administrador vê qualquer profissional; o profissional vê só os próprios números.
  if (actor.role !== 'ADMIN' && professional.userId !== actor.id) {
    throw new AppError(403, 'Você não tem permissão para esta ação');
  }

  const { from: periodFrom, to: periodTo } = resolvePeriod({ from, to });

  const where = { companyId: actor.companyId, professionalId, startsAt: { gte: periodFrom, lt: periodTo } };

  const [grouped, completedSum, completedRows, topGrouped] = await Promise.all([
    prisma.appointment.groupBy({ by: ['status'], where, _count: { _all: true } }),
    prisma.appointment.aggregate({ where: { ...where, status: 'COMPLETED' }, _sum: { price: true } }),
    prisma.appointment.findMany({
      where: { ...where, status: 'COMPLETED', startedAt: { not: null }, completedAt: { not: null } },
      select: { startedAt: true, completedAt: true },
      orderBy: { startsAt: 'desc' },
      take: MAX_DURATION_SAMPLES,
    }),
    prisma.appointment.groupBy({
      by: ['serviceId'],
      where: { ...where, status: 'COMPLETED' },
      _count: { _all: true },
      orderBy: { _count: { serviceId: 'desc' } },
      take: 5,
    }),
  ]);

  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const row of grouped) byStatus[row.status] = row._count._all;
  const total = Object.values(byStatus).reduce((a, b) => a + b, 0);

  // Taxa de comparecimento: dos atendimentos que "deveriam ter acontecido" (concluídos + faltas),
  // quantos compareceram. Cancelamentos não entram nessa conta.
  const attendanceRate = percent(byStatus.COMPLETED, byStatus.COMPLETED + byStatus.NO_SHOW);
  const cancellationRate = percent(byStatus.CANCELLED, total);

  const durations = completedRows.map((r) => (r.completedAt.getTime() - r.startedAt.getTime()) / 60000);
  const avgActualDurationMinutes = durations.length === 0 ? null : Math.round((durations.reduce((a, b) => a + b, 0) / durations.length) * 10) / 10;

  const services = await prisma.service.findMany({
    where: { id: { in: topGrouped.map((g) => g.serviceId) }, companyId: actor.companyId },
    select: { id: true, name: true },
  });
  const nameById = new Map(services.map((s) => [s.id, s.name]));
  const topServices = topGrouped.map((g) => ({ serviceId: g.serviceId, name: nameById.get(g.serviceId) ?? null, count: g._count._all }));

  return {
    period: { from: periodFrom.toISOString(), to: periodTo.toISOString() },
    total,
    byStatus,
    completed: byStatus.COMPLETED,
    noShow: byStatus.NO_SHOW,
    cancelled: byStatus.CANCELLED,
    attendanceRate,
    cancellationRate,
    // Soma dos preços dos atendimentos CONCLUÍDOS. NÃO é receita recebida: o controle de
    // pagamentos chega na Etapa 8.
    completedValue: completedSum._sum.price ? completedSum._sum.price.toFixed(2) : '0.00',
    avgActualDurationMinutes,
    topServices,
  };
}

export async function myIndicators(actor, query) {
  const mine = await prisma.professional.findFirst({ where: { userId: actor.id, companyId: actor.companyId }, select: { id: true } });
  if (!mine) throw new AppError(404, 'Cadastro de profissional não encontrado');
  return professionalIndicators(actor, mine.id, query);
}

// Resumo de TODOS os profissionais da empresa numa só consulta (para os cards da tela de profissionais).
// Período pelo horário MARCADO (startsAt); "hoje" é o dia de hoje no fuso da empresa.
export async function professionalsSummary(actor, { from, to }) {
  const { from: periodFrom, to: periodTo } = resolvePeriod({ from, to });
  const companyId = actor.companyId;

  const [company, professionals] = await Promise.all([
    prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } }),
    prisma.professional.findMany({ where: { companyId }, select: { id: true } }),
  ]);
  const tz = company.timezone;
  const today = toDateString(getZonedParts(new Date(), tz));
  const dayStart = zonedTimeToUtc(today, 0, tz);
  const dayEnd = zonedTimeToUtc(addDays(today, 1), 0, tz);

  const where = { companyId, startsAt: { gte: periodFrom, lt: periodTo } };
  const [statusGroups, valueGroups, todayGroups] = await Promise.all([
    prisma.appointment.groupBy({ by: ['professionalId', 'status'], where, _count: { _all: true } }),
    prisma.appointment.groupBy({ by: ['professionalId'], where: { ...where, status: 'COMPLETED' }, _sum: { price: true } }),
    prisma.appointment.groupBy({
      by: ['professionalId', 'status'],
      where: { companyId, startsAt: { gte: dayStart, lt: dayEnd } },
      _count: { _all: true },
    }),
  ]);

  return {
    period: { from: periodFrom.toISOString(), to: periodTo.toISOString(), timezone: tz },
    data: buildProfessionalMetrics({
      professionalIds: professionals.map((p) => p.id),
      statusRows: statusGroups.map((g) => ({ professionalId: g.professionalId, status: g.status, count: g._count._all })),
      valueRows: valueGroups.map((g) => ({ professionalId: g.professionalId, value: g._sum.price ?? 0 })),
      todayRows: todayGroups.map((g) => ({ professionalId: g.professionalId, status: g.status, count: g._count._all })),
    }),
  };
}
