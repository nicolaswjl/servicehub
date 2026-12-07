import { z } from 'zod';
import { isoDateTime } from './schedule.js';
import { emailSchema, nameSchema } from './auth.js';

const phoneSchema = z
  .string()
  .trim()
  .regex(/^[0-9+()\-\s]{8,20}$/, 'Telefone inválido (use números, espaços, +, - e parênteses)');

// Administrador cadastrando um cliente (e-mail e telefone são opcionais).
export const createClientSchema = z
  .object({
    name: nameSchema,
    email: emailSchema.optional(),
    phone: phoneSchema.optional(),
  })
  .strict();

// null apaga o campo; ausente mantém como está.
export const updateClientSchema = z
  .object({
    name: nameSchema.optional(),
    email: emailSchema.nullable().optional(),
    phone: phoneSchema.nullable().optional(),
    active: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, { message: 'Informe ao menos um campo' });

// O próprio cliente só pode mudar nome e telefone (não pode se desativar).
export const updateMyClientSchema = z
  .object({
    name: nameSchema.optional(),
    phone: phoneSchema.nullable().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, { message: 'Informe ao menos um campo' });

export const listClientsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  active: z.enum(['true', 'false']).optional(),
  hasAppointments: z.enum(['true', 'false']).optional(), // true = já tem agendamento; false = nunca teve
});

// Indicadores do topo da tela de clientes (período opcional; padrão: últimos 30 dias).
export const clientSummaryQuerySchema = z
  .object({ from: isoDateTime.optional(), to: isoDateTime.optional() })
  .refine((q) => !q.from || !q.to || q.from < q.to, { message: '"from" deve ser anterior a "to"', path: ['to'] });
