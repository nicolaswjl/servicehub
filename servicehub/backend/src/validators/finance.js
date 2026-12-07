import { z } from 'zod';
import { isoDateTime } from './schedule.js';

const uuid = z.string().uuid('ID inválido');
const METHODS = ['CASH', 'PIX', 'CREDIT_CARD', 'DEBIT_CARD', 'BANK_TRANSFER', 'OTHER'];
const methodSchema = z.enum(METHODS, { errorMap: () => ({ message: `Método inválido. Use: ${METHODS.join(', ')}` }) });

// Valor em reais, maior que zero, com no máximo 2 casas decimais.
const moneySchema = z
  .number({ invalid_type_error: 'O valor deve ser um número' })
  .gt(0, 'O valor deve ser maior que zero')
  .max(99999999.99, 'Valor muito alto')
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Use no máximo 2 casas decimais');

const nonEmpty = (data) => Object.keys(data).length > 0;

// ----- Pagamentos -----
export const createPaymentSchema = z.object({ appointmentId: uuid }).strict();

export const paymentEntrySchema = z
  .object({
    type: z.enum(['RECEIPT', 'REFUND']),
    amount: moneySchema,
    method: methodSchema,
    occurredAt: isoDateTime.optional(), // padrão: agora
    note: z.string().trim().max(300).optional(),
    idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,100}$/, 'Use de 8 a 100 caracteres: letras, números, "-" e "_"').optional(),
  })
  .strict();

export const listPaymentsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    status: z.enum(['PENDING', 'PARTIAL', 'PAID', 'REFUNDED']).optional(),
    clientId: uuid.optional(),
    appointmentId: uuid.optional(),
    from: isoDateTime.optional(), // data do ATENDIMENTO (início do período)
    to: isoDateTime.optional(),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .refine((q) => !q.from || !q.to || q.from < q.to, { message: '"from" deve ser anterior a "to"', path: ['to'] });

// ----- Histórico de lançamentos e resumo -----
export const listEntriesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    from: isoDateTime.optional(),
    to: isoDateTime.optional(),
    type: z.enum(['RECEIPT', 'REFUND']).optional(),
    method: methodSchema.optional(),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .refine((q) => !q.from || !q.to || q.from < q.to, { message: '"from" deve ser anterior a "to"', path: ['to'] });

export const summaryQuerySchema = z
  .object({ from: isoDateTime.optional(), to: isoDateTime.optional() })
  .refine((q) => !q.from || !q.to || q.from < q.to, { message: '"from" deve ser anterior a "to"', path: ['to'] });

// ----- Despesas -----
const descriptionSchema = z.string().trim().min(2, 'Descrição muito curta').max(160);
const categorySchema = z.string().trim().min(2).max(60);

export const createExpenseSchema = z
  .object({
    description: descriptionSchema,
    category: categorySchema,
    amount: moneySchema,
    incurredAt: isoDateTime.optional(), // padrão: agora
    method: methodSchema.optional(),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

export const updateExpenseSchema = z
  .object({
    description: descriptionSchema.optional(),
    category: categorySchema.optional(),
    amount: moneySchema.optional(),
    incurredAt: isoDateTime.optional(),
    method: methodSchema.nullable().optional(),
    note: z.string().trim().max(300).nullable().optional(),
  })
  .strict()
  .refine(nonEmpty, { message: 'Informe ao menos um campo' });

export const voidExpenseSchema = z.object({ reason: z.string().trim().min(3).max(200) }).strict();

export const listExpensesQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    from: isoDateTime.optional(),
    to: isoDateTime.optional(),
    category: z.string().trim().max(60).optional(),
    includeVoided: z.enum(['true', 'false']).default('false'),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .refine((q) => !q.from || !q.to || q.from < q.to, { message: '"from" deve ser anterior a "to"', path: ['to'] });

// ----- Gráficos e histórico unificado -----
export const timeseriesQuerySchema = z
  .object({
    from: isoDateTime.optional(),
    to: isoDateTime.optional(),
    granularity: z.enum(['day', 'month']).default('day'),
  })
  .refine((q) => !q.from || !q.to || q.from < q.to, { message: '"from" deve ser anterior a "to"', path: ['to'] });

// kind: all = tudo; receipts = recebimentos; refunds = estornos; expenses = despesas (não anuladas).
export const movementsQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    from: isoDateTime.optional(),
    to: isoDateTime.optional(),
    kind: z.enum(['all', 'receipts', 'refunds', 'expenses']).default('all'),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .refine((q) => !q.from || !q.to || q.from < q.to, { message: '"from" deve ser anterior a "to"', path: ['to'] });
