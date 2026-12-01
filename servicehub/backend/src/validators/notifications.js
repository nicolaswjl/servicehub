import { z } from 'zod';
import { isoDateTime } from './schedule.js';

export const listNotificationsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  unread: z.enum(['true', 'false']).default('false'),
});

export const listAuditQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    action: z.string().trim().max(60).optional(),
    entity: z.string().trim().max(40).optional(),
    entityId: z.string().trim().max(64).optional(),
    actorId: z.string().uuid('ID inválido').optional(),
    from: isoDateTime.optional(),
    to: isoDateTime.optional(),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .refine((q) => !q.from || !q.to || q.from < q.to, { message: '"from" deve ser anterior a "to"', path: ['to'] });
