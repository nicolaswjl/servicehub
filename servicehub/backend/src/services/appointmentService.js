import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { BLOCKING_STATUSES, MAX_ADVANCE_DAYS, candidateStarts } from '../utils/schedule.js';
import { EARLY_START_MINUTES, STATUS_LABELS, canTransition } from '../utils/appointmentFlow.js';
import { getZonedParts, toDateString, weekdayOf, zonedTimeToUtc } from '../utils/timezone.js';
import { ensureProfile } from './profileService.js';
import { loadBookingContext } from './availabilityService.js';
import { ensurePayment } from './paymentService.js';
import * as audit from './auditService.js';
import * as notify from './notificationService.js';

// Transações de agendamento podem esperar a vez de outras (por causa da trava), então damos mais tempo.
const TX_OPTIONS = { maxWait: 10000, timeout: 20000 };

// Limite de agendamentos em aberto por cliente (evita que uma conta "segure" a agenda inteira).
export const MAX_OPEN_APPOINTMENTS_PER_CLIENT = 10;

const appointmentSelect = {
  id: true,
  companyId: true,
  clientId: true,
  professionalId: true,
  serviceId: true,
  startsAt: true,
  endsAt: true,
  status: true,
  price: true,
  durationMinutes: true,
  notes: true,
  cancelReason: true,
  startedAt: true,
  completedAt: true,
  professionalNotes: true,
  createdAt: true,
  updatedAt: true,
  client: { select: { id: true, name: true, phone: true } },
  professional: { select: { id: true, user: { select: { name: true } } } },
  service: { select: { id: true, name: true } },
};

// Monta a resposta. As observações internas do profissional NUNCA saem para o cliente.
const view = (a, actor) => {
  const out = {
    ...a,
    price: a.price.toFixed(2),
    professional: { id: a.professional.id, name: a.professional.user.name },
  };
  if (actor.role === 'CLIENT') delete out.professionalNotes;
  return out;
};

// ---------- Travas (evitam que duas requisições mexam no mesmo recurso ao mesmo tempo) ----------
// "SELECT ... FOR UPDATE" bloqueia a linha até o fim da transação. Quem chegar depois espera
// e, ao continuar, já enxerga o que a primeira gravou.
// Ordem das travas, sempre: primeiro o agendamento, depois o profissional (evita impasse).

const lockProfessional = (tx, companyId, professionalId) =>
  tx.$queryRaw`SELECT id FROM "Professional" WHERE id = ${professionalId} AND "companyId" = ${companyId} FOR UPDATE`;

const lockAppointment = (tx, companyId, appointmentId) =>
  tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${appointmentId} AND "companyId" = ${companyId} FOR UPDATE`;

// ---------- Quem pode ver o quê ----------

// Cliente vê só os próprios agendamentos; profissional, só os dele; administrador, todos da empresa.
async function scopeWhere(actor, db = prisma) {
  const where = { companyId: actor.companyId };
  if (actor.role === 'CLIENT') {
    const mine = await db.client.findFirst({ where: { userId: actor.id, companyId: actor.companyId }, select: { id: true } });
    where.clientId = mine?.id ?? 'sem-cadastro';
  } else if (actor.role === 'PROFESSIONAL') {
    const mine = await db.professional.findFirst({ where: { userId: actor.id, companyId: actor.companyId }, select: { id: true } });
    where.professionalId = mine?.id ?? 'sem-cadastro';
  }
  return where;
}

async function findForActor(tx, actor, id) {
  const scope = await scopeWhere(actor, tx);
  const appointment = await tx.appointment.findFirst({ where: { id, ...scope }, select: appointmentSelect });
  if (!appointment) throw new AppError(404, 'Agendamento não encontrado');
  return appointment;
}

const getCompany = (actor) =>
  prisma.company.findUnique({ where: { id: actor.companyId }, select: { timezone: true, cancellationHoursBefore: true } });

// O cliente só pode cancelar/remarcar com a antecedência mínima definida pela empresa.
function assertClientWindow(actor, appointment, company, what) {
  if (actor.role !== 'CLIENT') return;
  const needed = company.cancellationHoursBefore * 3600000;
  if (appointment.startsAt.getTime() - Date.now() < needed) {
    throw new AppError(409, `${what} só é permitido com pelo menos ${company.cancellationHoursBefore}h de antecedência`);
  }
}

// ---------- Regras de horário ----------

// Todas as regras para um horário poder ser reservado. Deve rodar DENTRO da transação,
// depois de travar o profissional.
async function assertBookable(tx, { companyId, professionalId, serviceId, startsAt, durationMinutes, timezone, ignoreAppointmentId }) {
  const now = Date.now();
  if (startsAt.getTime() <= now) throw new AppError(400, 'Não é possível agendar no passado');
  if (startsAt.getTime() > now + MAX_ADVANCE_DAYS * 86400000) throw new AppError(400, 'Data distante demais');

  const { service } = await loadBookingContext(tx, { companyId, professionalId, serviceId });
  const duration = durationMinutes ?? service.durationMinutes;

  // O horário (visto no fuso da empresa) precisa ser exatamente um dos horários oferecidos:
  // dentro do expediente, fora do intervalo, e com o atendimento cabendo inteiro na janela.
  const local = getZonedParts(startsAt, timezone);
  const dateStr = toDateString(local);
  const minutes = local.hour * 60 + local.minute;
  const workingHours = await tx.workingHours.findUnique({
    where: { professionalId_weekday: { professionalId, weekday: weekdayOf(dateStr) } },
  });
  const exact = zonedTimeToUtc(dateStr, minutes, timezone).getTime() === startsAt.getTime();
  if (!workingHours || !exact || !candidateStarts(workingHours, duration).includes(minutes)) {
    throw new AppError(400, 'Horário fora do expediente ou indisponível para este serviço');
  }

  const endsAt = new Date(startsAt.getTime() + duration * 60000);

  const blocked = await tx.blockedTime.findFirst({
    where: { companyId, professionalId, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
    select: { id: true },
  });
  if (blocked) throw new AppError(409, 'O profissional não atende neste horário');

  const conflict = await tx.appointment.findFirst({
    where: {
      companyId,
      professionalId,
      status: { in: BLOCKING_STATUSES },
      startsAt: { lt: endsAt },
      endsAt: { gt: startsAt },
      ...(ignoreAppointmentId ? { id: { not: ignoreAppointmentId } } : {}),
    },
    select: { id: true },
  });
  if (conflict) throw new AppError(409, 'Este horário já está ocupado');

  return { service, endsAt };
}

// Grava a mudança no histórico do agendamento e na auditoria geral.
async function recordChange(tx, actor, appointment, { action, toStatus, note, details }) {
  await tx.appointmentHistory.create({
    data: {
      companyId: actor.companyId,
      appointmentId: appointment.id,
      action,
      fromStatus: appointment.status ?? null,
      toStatus,
      actorId: actor.id,
      note,
      details,
    },
  });
  await audit.record(
    { companyId: actor.companyId, actorId: actor.id, action: `APPOINTMENT_${action}`, entity: 'Appointment', entityId: appointment.id, details },
    tx
  );
}

// Passo a passo comum de toda mudança de status:
// trava o agendamento -> confere permissão de acesso -> confere se a transição é válida ->
// regras extras (check) -> grava -> histórico e auditoria.
async function applyTransition(actor, id, { to, action, note, check, buildData, after }) {
  return prisma.$transaction(async (tx) => {
    await lockAppointment(tx, actor.companyId, id);
    const current = await findForActor(tx, actor, id);

    if (!canTransition(current.status, to)) {
      throw new AppError(409, `Não é possível passar de "${STATUS_LABELS[current.status]}" para "${STATUS_LABELS[to]}"`);
    }
    if (check) await check(current, tx);

    const { data = {}, details } = buildData ? buildData(current) : {};
    await tx.appointment.updateMany({ where: { id, companyId: actor.companyId }, data: { status: to, ...data } });
    await recordChange(tx, actor, current, { action, toStatus: to, note, details });
    // Efeitos extras que precisam acontecer na MESMA transação (se falharem, a mudança de status desfaz).
    if (after) await after(tx, current);
    await notify.appointmentEvent(tx, actor, id, action); // avisa as outras pessoas envolvidas (STARTED não gera aviso)

    return view(await tx.appointment.findFirst({ where: { id, companyId: actor.companyId }, select: appointmentSelect }), actor);
  }, TX_OPTIONS);
}

// ---------- Operações ----------

export async function create(actor, { serviceId, professionalId, startsAt, notes, clientId }) {
  let targetClientId;
  if (actor.role === 'CLIENT') {
    if (clientId) throw new AppError(400, 'clientId não é permitido para clientes');
    await ensureProfile(prisma, actor);
    const mine = await prisma.client.findFirst({
      where: { userId: actor.id, companyId: actor.companyId, active: true },
      select: { id: true },
    });
    if (!mine) throw new AppError(403, 'Cadastro de cliente inativo');
    targetClientId = mine.id;
  } else {
    if (!clientId) throw new AppError(400, 'Informe o clientId');
    const client = await prisma.client.findFirst({ where: { id: clientId, companyId: actor.companyId, active: true }, select: { id: true } });
    if (!client) throw new AppError(400, 'Cliente inválido ou inativo');
    targetClientId = client.id;
  }

  const company = await getCompany(actor);

  if (actor.role === 'CLIENT') {
    const open = await prisma.appointment.count({
      where: { companyId: actor.companyId, clientId: targetClientId, status: { in: ['SCHEDULED', 'CONFIRMED'] }, startsAt: { gt: new Date() } },
    });
    if (open >= MAX_OPEN_APPOINTMENTS_PER_CLIENT) {
      throw new AppError(409, `Você já tem ${MAX_OPEN_APPOINTMENTS_PER_CLIENT} agendamentos em aberto. Conclua ou cancele algum antes de marcar outro`);
    }
  }

  return prisma.$transaction(async (tx) => {
    await lockProfessional(tx, actor.companyId, professionalId);
    const { service, endsAt } = await assertBookable(tx, {
      companyId: actor.companyId,
      professionalId,
      serviceId,
      startsAt,
      timezone: company.timezone,
    });

    const appointment = await tx.appointment.create({
      data: {
        companyId: actor.companyId,
        clientId: targetClientId,
        professionalId,
        serviceId,
        startsAt,
        endsAt,
        price: service.price, // "foto" do preço no momento da reserva
        durationMinutes: service.durationMinutes,
        notes,
      },
      select: appointmentSelect,
    });
    await recordChange(tx, actor, { id: appointment.id, status: null }, {
      action: 'CREATED',
      toStatus: 'SCHEDULED',
      details: { professionalId, serviceId, startsAt: startsAt.toISOString() },
    });
    await notify.appointmentEvent(tx, actor, appointment.id, 'CREATED');
    return view(appointment, actor);
  }, TX_OPTIONS);
}

export async function list(actor, query) {
  const where = await scopeWhere(actor);
  if (query.status) where.status = query.status;
  if (query.serviceId) where.serviceId = query.serviceId;
  // Estes filtros só valem se o perfil já não estiver restrito por escopo (evita "furar" a restrição).
  if (query.professionalId && !where.professionalId) where.professionalId = query.professionalId;
  if (query.clientId && !where.clientId) where.clientId = query.clientId;
  if (query.from || query.to) {
    where.startsAt = { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lt: query.to } : {}) };
  }

  const [total, rows] = await prisma.$transaction([
    prisma.appointment.count({ where }),
    prisma.appointment.findMany({
      where,
      select: appointmentSelect,
      orderBy: [{ startsAt: query.order }, { id: 'asc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);
  return { data: rows.map((a) => view(a, actor)), page: query.page, pageSize: query.pageSize, total };
}

export async function getById(actor, id) {
  const appointment = await findForActor(prisma, actor, id);
  const history = await prisma.appointmentHistory.findMany({
    where: { appointmentId: id, companyId: actor.companyId },
    orderBy: { createdAt: 'asc' },
    select: {
      id: true,
      action: true,
      fromStatus: true,
      toStatus: true,
      note: true,
      details: true,
      createdAt: true,
      actor: { select: { id: true, name: true, role: true } },
    },
  });
  return { ...view(appointment, actor), history };
}

// Profissional (dono do agendamento) ou administrador confirma um agendamento "Agendado".
export const confirm = (actor, id) =>
  applyTransition(actor, id, {
    to: 'CONFIRMED',
    action: 'CONFIRMED',
    check: (current) => {
      if (current.startsAt.getTime() <= Date.now()) throw new AppError(409, 'O horário deste agendamento já passou');
    },
  });

export async function cancel(actor, id, { reason }) {
  const company = await getCompany(actor);
  return applyTransition(actor, id, {
    to: 'CANCELLED',
    action: 'CANCELLED',
    note: reason,
    check: (current) => assertClientWindow(actor, current, company, 'O cancelamento'),
    buildData: () => ({ data: { cancelReason: reason ?? null } }),
  });
}

// ---------- Atendimento (Etapa 7) ----------

// Confirmado -> Em andamento. Registra o horário real de início.
export const start = (actor, id) =>
  applyTransition(actor, id, {
    to: 'IN_PROGRESS',
    action: 'STARTED',
    check: async (current, tx) => {
      if (current.startsAt.getTime() - Date.now() > EARLY_START_MINUTES * 60000) {
        throw new AppError(409, `O atendimento só pode ser iniciado a partir de ${EARLY_START_MINUTES} minutos antes do horário marcado`);
      }
      // Um profissional atende uma pessoa por vez. A trava evita que dois inícios simultâneos passem juntos.
      await lockProfessional(tx, current.companyId, current.professionalId);
      const running = await tx.appointment.findFirst({
        where: { companyId: current.companyId, professionalId: current.professionalId, status: 'IN_PROGRESS', id: { not: current.id } },
        select: { id: true },
      });
      if (running) throw new AppError(409, 'Já existe um atendimento em andamento para este profissional');
    },
    buildData: () => {
      const startedAt = new Date();
      return { data: { startedAt }, details: { startedAt: startedAt.toISOString() } };
    },
  });

// Em andamento -> Concluído. Registra o horário real de fim e, se enviadas, as observações.
export const complete = (actor, id, { notes }) =>
  applyTransition(actor, id, {
    to: 'COMPLETED',
    action: 'COMPLETED',
    // Concluir o atendimento gera a cobrança (Pendente) no mesmo instante.
    after: (tx, current) => ensurePayment(tx, actor.companyId, current),
    buildData: (current) => {
      const completedAt = new Date();
      return {
        data: { completedAt, ...(notes !== undefined ? { professionalNotes: notes } : {}) },
        // As observações ficam só no agendamento, não vão para o histórico visível ao cliente.
        details: { startedAt: current.startedAt?.toISOString() ?? null, completedAt: completedAt.toISOString() },
      };
    },
  });

// Confirmado -> Não compareceu. Só depois do horário marcado. Libera o horário do profissional.
export const noShow = (actor, id) =>
  applyTransition(actor, id, {
    to: 'NO_SHOW',
    action: 'NO_SHOW',
    check: (current) => {
      if (current.startsAt.getTime() > Date.now()) {
        throw new AppError(409, 'Só é possível registrar não comparecimento depois do horário marcado');
      }
    },
  });

// Observações internas do profissional (enquanto em andamento ou depois de concluído).
export async function setProfessionalNotes(actor, id, { notes }) {
  return prisma.$transaction(async (tx) => {
    await lockAppointment(tx, actor.companyId, id);
    const current = await findForActor(tx, actor, id);
    if (!['IN_PROGRESS', 'COMPLETED'].includes(current.status)) {
      throw new AppError(409, 'Observações só podem ser registradas em atendimentos em andamento ou concluídos');
    }
    await tx.appointment.updateMany({
      where: { id, companyId: actor.companyId },
      data: { professionalNotes: notes === '' ? null : notes },
    });
    // Auditoria SEM o conteúdo: as observações podem conter informações sensíveis.
    await audit.record({ companyId: actor.companyId, actorId: actor.id, action: 'APPOINTMENT_NOTES_UPDATED', entity: 'Appointment', entityId: id }, tx);
    return view(await tx.appointment.findFirst({ where: { id, companyId: actor.companyId }, select: appointmentSelect }), actor);
  }, TX_OPTIONS);
}

// Remarcar = mudar horário (e, opcionalmente, o profissional). Volta para "Agendado":
// o novo horário precisa ser confirmado de novo. Preço e duração originais são mantidos.
export async function reschedule(actor, id, { startsAt, professionalId }) {
  const company = await getCompany(actor);
  return prisma.$transaction(async (tx) => {
    await lockAppointment(tx, actor.companyId, id);
    const current = await findForActor(tx, actor, id);
    if (!['SCHEDULED', 'CONFIRMED'].includes(current.status)) {
      throw new AppError(409, 'Só é possível remarcar agendamentos Agendados ou Confirmados');
    }
    assertClientWindow(actor, current, company, 'A remarcação');

    const targetProfessionalId = professionalId ?? current.professionalId;
    if (startsAt.getTime() === current.startsAt.getTime() && targetProfessionalId === current.professionalId) {
      throw new AppError(400, 'Informe um horário ou profissional diferente do atual');
    }

    await lockProfessional(tx, actor.companyId, targetProfessionalId);
    const { endsAt } = await assertBookable(tx, {
      companyId: actor.companyId,
      professionalId: targetProfessionalId,
      serviceId: current.serviceId,
      startsAt,
      durationMinutes: current.durationMinutes,
      timezone: company.timezone,
      ignoreAppointmentId: id,
    });

    await tx.appointment.updateMany({
      where: { id, companyId: actor.companyId },
      data: { startsAt, endsAt, professionalId: targetProfessionalId, status: 'SCHEDULED' },
    });
    await recordChange(tx, actor, current, {
      action: 'RESCHEDULED',
      toStatus: 'SCHEDULED',
      details: {
        fromStartsAt: current.startsAt.toISOString(),
        toStartsAt: startsAt.toISOString(),
        fromProfessionalId: current.professionalId,
        toProfessionalId: targetProfessionalId,
      },
    });
    await notify.appointmentEvent(tx, actor, id, 'RESCHEDULED', {
      previousProfessionalId: targetProfessionalId !== current.professionalId ? current.professionalId : undefined,
    });
    return view(await tx.appointment.findFirst({ where: { id, companyId: actor.companyId }, select: appointmentSelect }), actor);
  }, TX_OPTIONS);
}
