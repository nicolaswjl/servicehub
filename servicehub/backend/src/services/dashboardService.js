import { prisma } from '../config/prisma.js';
import { fromCents, toCents } from '../utils/money.js';
import { resolvePeriod } from '../utils/period.js';
import * as financeService from './financeService.js';

const STATUSES = ['SCHEDULED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW'];
const percent = (part, whole) => (whole === 0 ? null : Math.round((part / whole) * 1000) / 10);
const centsOf = (decimal) => (decimal ? toCents(decimal) : 0);

// Painel do administrador. Tudo filtrado pela empresa do token.
// Atendimentos: período pelo horário MARCADO (startsAt). Dinheiro: regime de caixa (ver financeService).
export async function dashboard(actor, query) {
  const { from, to } = resolvePeriod(query);
  const companyId = actor.companyId;
  const where = { companyId, startsAt: { gte: from, lt: to } };

  const company = await prisma.company.findUnique({ where: { id: companyId }, select: { timezone: true } });
  const tz = company.timezone;

  const [grouped, completedSum, newClients, topServiceRows, topProfessionalRows, finance, revenueRows, appointmentRows] = await Promise.all([
    prisma.appointment.groupBy({ by: ['status'], where, _count: { _all: true } }),
    prisma.appointment.aggregate({ where: { ...where, status: 'COMPLETED' }, _sum: { price: true } }),
    prisma.client.count({ where: { companyId, createdAt: { gte: from, lt: to } } }),
    prisma.appointment.groupBy({
      by: ['serviceId'],
      where: { ...where, status: 'COMPLETED' },
      _count: { _all: true },
      _sum: { price: true },
      orderBy: { _count: { serviceId: 'desc' } },
      take: 5,
    }),
    prisma.appointment.groupBy({
      by: ['professionalId'],
      where: { ...where, status: 'COMPLETED' },
      _count: { _all: true },
      _sum: { price: true },
      orderBy: { _count: { professionalId: 'desc' } },
      take: 5,
    }),
    financeService.summary(actor, { from, to }),
    // Série diária no fuso da empresa. As colunas guardam UTC sem fuso: primeiro dizemos "isto é UTC", depois convertemos.
    prisma.$queryRaw`
      SELECT to_char((("occurredAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz})::date, 'YYYY-MM-DD') AS day,
             COALESCE(SUM(amount) FILTER (WHERE type = 'RECEIPT'), 0)::text AS received,
             COALESCE(SUM(amount) FILTER (WHERE type = 'REFUND'), 0)::text AS refunded
      FROM "PaymentEntry"
      WHERE "companyId" = ${companyId} AND "occurredAt" >= ${from} AND "occurredAt" < ${to}
      GROUP BY 1 ORDER BY 1`,
    prisma.$queryRaw`
      SELECT to_char((("startsAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz})::date, 'YYYY-MM-DD') AS day,
             COUNT(*)::int AS total,
             (COUNT(*) FILTER (WHERE status = 'COMPLETED'))::int AS completed
      FROM "Appointment"
      WHERE "companyId" = ${companyId} AND "startsAt" >= ${from} AND "startsAt" < ${to}
      GROUP BY 1 ORDER BY 1`,
  ]);

  const byStatus = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const row of grouped) byStatus[row.status] = row._count._all;
  const total = Object.values(byStatus).reduce((a, b) => a + b, 0);

  const [services, professionals] = await Promise.all([
    prisma.service.findMany({ where: { companyId, id: { in: topServiceRows.map((r) => r.serviceId) } }, select: { id: true, name: true } }),
    prisma.professional.findMany({
      where: { companyId, id: { in: topProfessionalRows.map((r) => r.professionalId) } },
      select: { id: true, user: { select: { name: true } } },
    }),
  ]);
  const serviceName = new Map(services.map((s) => [s.id, s.name]));
  const professionalName = new Map(professionals.map((p) => [p.id, p.user.name]));

  return {
    period: { from: from.toISOString(), to: to.toISOString(), timezone: tz },
    appointments: {
      total,
      byStatus,
      attendanceRate: percent(byStatus.COMPLETED, byStatus.COMPLETED + byStatus.NO_SHOW),
      cancellationRate: percent(byStatus.CANCELLED, total),
      noShowRate: percent(byStatus.NO_SHOW, total),
      completedValue: fromCents(centsOf(completedSum._sum.price)),
    },
    newClients,
    finance: {
      receipts: finance.receipts,
      refunds: finance.refunds,
      revenue: finance.revenue,
      expenses: finance.expenses,
      estimatedProfit: finance.estimatedProfit,
      receivable: finance.receivable,
    },
    topServices: topServiceRows.map((r) => ({
      serviceId: r.serviceId,
      name: serviceName.get(r.serviceId) ?? '(removido)',
      completed: r._count._all,
      value: fromCents(centsOf(r._sum.price)),
    })),
    topProfessionals: topProfessionalRows.map((r) => ({
      professionalId: r.professionalId,
      name: professionalName.get(r.professionalId) ?? '(removido)',
      completed: r._count._all,
      value: fromCents(centsOf(r._sum.price)),
    })),
    revenueByDay: revenueRows.map((r) => ({
      date: r.day,
      received: fromCents(toCents(r.received)),
      refunded: fromCents(toCents(r.refunded)),
      net: fromCents(toCents(r.received) - toCents(r.refunded)),
    })),
    appointmentsByDay: appointmentRows.map((r) => ({ date: r.day, total: r.total, completed: r.completed })),
  };
}
