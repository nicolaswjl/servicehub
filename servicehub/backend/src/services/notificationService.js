import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { formatLocalDateTime } from '../utils/timezone.js';

// ---------- Criar notificações (chamado de dentro das transações dos outros serviços) ----------
// Se a operação principal falhar e desfizer a transação, a notificação some junto: nunca avisamos de algo que não aconteceu.

// Quem recebe aviso de cada evento do agendamento. O autor da ação nunca é avisado dele mesmo.
const APPOINTMENT_EVENTS = {
  CREATED: { title: 'Novo agendamento', verb: 'foi agendado', to: ['client', 'professional'] },
  CONFIRMED: { title: 'Agendamento confirmado', verb: 'foi confirmado', to: ['client', 'professional'] },
  CANCELLED: { title: 'Agendamento cancelado', verb: 'foi cancelado', to: ['client', 'professional'] },
  RESCHEDULED: { title: 'Agendamento remarcado', verb: 'foi remarcado', to: ['client', 'professional'] },
  COMPLETED: { title: 'Atendimento concluído', verb: 'foi concluído', to: ['client'] },
  NO_SHOW: { title: 'Falta registrada', verb: 'teve falta registrada', to: ['client'] },
};

export async function appointmentEvent(tx, actor, appointmentId, event, { previousProfessionalId } = {}) {
  const rule = APPOINTMENT_EVENTS[event];
  if (!rule) return; // eventos sem aviso (ex.: STARTED)

  const appointment = await tx.appointment.findFirst({
    where: { id: appointmentId, companyId: actor.companyId },
    select: {
      id: true,
      startsAt: true,
      client: { select: { name: true, userId: true } },
      professional: { select: { userId: true } },
      service: { select: { name: true } },
      company: { select: { timezone: true } },
    },
  });
  if (!appointment) return;

  const recipients = new Set();
  if (rule.to.includes('client') && appointment.client.userId) recipients.add(appointment.client.userId);
  if (rule.to.includes('professional')) recipients.add(appointment.professional.userId);
  if (previousProfessionalId) {
    const previous = await tx.professional.findFirst({ where: { id: previousProfessionalId, companyId: actor.companyId }, select: { userId: true } });
    if (previous) recipients.add(previous.userId);
  }
  recipients.delete(actor.id);
  if (recipients.size === 0) return;

  const when = formatLocalDateTime(appointment.startsAt, appointment.company.timezone);
  // Sem motivo de cancelamento nem observações: o aviso pode ir para outra pessoa.
  const message = `${appointment.service.name} em ${when} (cliente: ${appointment.client.name}) ${rule.verb}.`;
  await tx.notification.createMany({
    data: [...recipients].map((userId) => ({
      companyId: actor.companyId,
      userId,
      type: `APPOINTMENT_${event}`,
      title: rule.title,
      message,
      appointmentId: appointment.id,
    })),
  });
}

const brl = (value) => `R$ ${value.replace('.', ',')}`;

// Aviso ao cliente (se ele tiver conta) quando um recebimento ou estorno é lançado.
export async function paymentEvent(tx, actor, paymentId, { type, amount }) {
  const payment = await tx.payment.findFirst({
    where: { id: paymentId, companyId: actor.companyId },
    select: { appointmentId: true, client: { select: { userId: true } } },
  });
  const userId = payment?.client.userId;
  if (!userId || userId === actor.id) return;
  const receipt = type === 'RECEIPT';
  await tx.notification.create({
    data: {
      companyId: actor.companyId,
      userId,
      type: receipt ? 'PAYMENT_RECEIPT' : 'PAYMENT_REFUND',
      title: receipt ? 'Pagamento recebido' : 'Estorno registrado',
      message: receipt ? `Recebemos ${brl(amount)}. Obrigado!` : `Foi registrado um estorno de ${brl(amount)}.`,
      appointmentId: payment.appointmentId,
    },
  });
}

// ---------- Consultar (cada usuário só enxerga as PRÓPRIAS notificações) ----------

const select = { id: true, type: true, title: true, message: true, appointmentId: true, readAt: true, createdAt: true };
const mine = (actor) => ({ companyId: actor.companyId, userId: actor.id });

export async function list(actor, { page, pageSize, unread }) {
  const where = { ...mine(actor), ...(unread === 'true' ? { readAt: null } : {}) };
  const [total, data, unreadCount] = await prisma.$transaction([
    prisma.notification.count({ where }),
    prisma.notification.findMany({ where, select, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip: (page - 1) * pageSize, take: pageSize }),
    prisma.notification.count({ where: { ...mine(actor), readAt: null } }),
  ]);
  return { data, page, pageSize, total, unread: unreadCount };
}

export async function unreadCount(actor) {
  return { unread: await prisma.notification.count({ where: { ...mine(actor), readAt: null } }) };
}

// Marcar como lida é idempotente: repetir não muda a data da primeira leitura.
export async function markRead(actor, id) {
  const exists = await prisma.notification.findFirst({ where: { id, ...mine(actor) }, select: { id: true } });
  if (!exists) throw new AppError(404, 'Notificação não encontrada');
  await prisma.notification.updateMany({ where: { id, ...mine(actor), readAt: null }, data: { readAt: new Date() } });
  return prisma.notification.findFirst({ where: { id, ...mine(actor) }, select });
}

export async function markAllRead(actor) {
  const result = await prisma.notification.updateMany({ where: { ...mine(actor), readAt: null }, data: { readAt: new Date() } });
  return { updated: result.count };
}
