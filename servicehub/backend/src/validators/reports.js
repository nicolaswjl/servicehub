import { z } from 'zod';
import { isoDateTime } from './schedule.js';

const uuid = z.string().uuid('ID inválido');
const periodRefine = [(q) => !q.from || !q.to || q.from < q.to, { message: '"from" deve ser anterior a "to"', path: ['to'] }];

export const dashboardQuerySchema = z.object({ from: isoDateTime.optional(), to: isoDateTime.optional() }).refine(...periodRefine);

// format=json (padrão) devolve os dados; format=csv devolve o arquivo para download.
const reportBase = {
  from: isoDateTime.optional(),
  to: isoDateTime.optional(),
  format: z.enum(['json', 'csv']).default('json'),
};

export const appointmentsReportQuerySchema = z
  .object({
    ...reportBase,
    status: z.enum(['SCHEDULED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED', 'NO_SHOW']).optional(),
    professionalId: uuid.optional(),
    serviceId: uuid.optional(),
    clientId: uuid.optional(),
  })
  .refine(...periodRefine);

export const paymentsReportQuerySchema = z
  .object({
    ...reportBase,
    type: z.enum(['RECEIPT', 'REFUND']).optional(),
    method: z.enum(['CASH', 'PIX', 'CREDIT_CARD', 'DEBIT_CARD', 'BANK_TRANSFER', 'OTHER']).optional(),
  })
  .refine(...periodRefine);

export const expensesReportQuerySchema = z
  .object({ ...reportBase, category: z.string().trim().max(60).optional() })
  .refine(...periodRefine);
