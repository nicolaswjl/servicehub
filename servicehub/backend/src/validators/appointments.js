import { z } from 'zod';
import { isoDateTime } from './schedule.js';

const uuid = z.string().uuid('ID inválido');

// "clientId" só vale para o administrador (cliente comum agenda sempre para si mesmo).
export const createAppointmentSchema = z
  .object({
    serviceId: uuid,
    professionalId: uuid,
    startsAt: isoDateTime,
    notes: z.string().trim().max(500).optional(),
    clientId: uuid.optional(),
  })
  .strict();

export const rescheduleAppointmentSchema = z
  .object({
    startsAt: isoDateTime,
    professionalId: uuid.optional(),
  })
  .strict();

// Observações internas do profissional (texto vazio apaga).
export const completeAppointmentSchema = z
  .object({ notes: z.string().trim().max(2000).optional() })
  .strict();

export const professionalNotesSchema = z
  .object({ notes: z.string().trim().max(2000) })
  .strict();

export const cancelAppointmentSchema = z
  .object({ reason: z.string().trim().max(300).optional() })
  .strict();

export const listAppointmentsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(200).default(50),
    from: isoDateTime.optional(), // início do período (inclusive)
    to: isoDateTime.optional(), // fim do período (exclusivo)
    status: z.enum(['SCHEDULED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW']).optional(),
    professionalId: uuid.optional(),
    clientId: uuid.optional(),
    serviceId: uuid.optional(),
    order: z.enum(['asc', 'desc']).default('asc'),
  })
  .refine((q) => !q.from || !q.to || q.from < q.to, { message: '"from" deve ser anterior a "to"', path: ['to'] });
