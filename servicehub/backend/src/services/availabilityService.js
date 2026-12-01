import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { BLOCKING_STATUSES, MAX_ADVANCE_DAYS, candidateStarts, overlaps } from '../utils/schedule.js';
import { addDays, getZonedParts, minutesToTime, toDateString, weekdayOf, zonedTimeToUtc } from '../utils/timezone.js';

// Confere se serviço e profissional podem ser usados em uma reserva:
// ambos da empresa, ativos, e o profissional realmente executa o serviço.
// "client" pode ser o prisma normal ou uma transação.
export async function loadBookingContext(client, { companyId, professionalId, serviceId }) {
  const service = await client.service.findFirst({ where: { id: serviceId, companyId, active: true } });
  if (!service) throw new AppError(400, 'Serviço inválido ou inativo');

  const professional = await client.professional.findFirst({
    where: { id: professionalId, companyId, active: true },
    select: { id: true },
  });
  if (!professional) throw new AppError(400, 'Profissional inválido ou inativo');

  const link = await client.professionalService.findUnique({
    where: { professionalId_serviceId: { professionalId, serviceId } },
  });
  if (!link || link.companyId !== companyId) throw new AppError(400, 'Este profissional não executa este serviço');

  return { service };
}

// Horários livres de um profissional, para um serviço, em uma data (AAAA-MM-DD, no fuso da empresa).
// Disponibilidade = expediente - intervalo - bloqueios - agendamentos existentes - horários passados.
export async function getAvailability(actor, { serviceId, professionalId, date }) {
  const company = await prisma.company.findUnique({ where: { id: actor.companyId }, select: { timezone: true } });
  const timezone = company.timezone;

  const { service } = await loadBookingContext(prisma, { companyId: actor.companyId, professionalId, serviceId });

  const today = toDateString(getZonedParts(new Date(), timezone));
  if (date < today) throw new AppError(400, 'A data está no passado');
  if (date > addDays(today, MAX_ADVANCE_DAYS)) throw new AppError(400, 'Data distante demais');

  const workingHours = await prisma.workingHours.findUnique({
    where: { professionalId_weekday: { professionalId, weekday: weekdayOf(date) } },
  });

  const dayStart = zonedTimeToUtc(date, 0, timezone);
  const dayEnd = zonedTimeToUtc(addDays(date, 1), 0, timezone);
  const range = { startsAt: { lt: dayEnd }, endsAt: { gt: dayStart } };

  const [appointments, blocks] = await Promise.all([
    prisma.appointment.findMany({
      where: { companyId: actor.companyId, professionalId, status: { in: BLOCKING_STATUSES }, ...range },
      select: { startsAt: true, endsAt: true },
    }),
    prisma.blockedTime.findMany({
      where: { companyId: actor.companyId, professionalId, ...range },
      select: { startsAt: true, endsAt: true },
    }),
  ]);
  const busy = [...appointments, ...blocks];

  const now = Date.now();
  const slots = [];
  for (const minute of candidateStarts(workingHours, service.durationMinutes)) {
    const startsAt = zonedTimeToUtc(date, minute, timezone);
    const endsAt = new Date(startsAt.getTime() + service.durationMinutes * 60000);
    if (startsAt.getTime() <= now) continue;
    if (busy.some((b) => overlaps(startsAt, endsAt, b.startsAt, b.endsAt))) continue;
    slots.push({ time: minutesToTime(minute), startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() });
  }

  return { date, timezone, durationMinutes: service.durationMinutes, slots };
}
