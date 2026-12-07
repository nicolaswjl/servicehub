import { z } from 'zod';
import { emailSchema, nameSchema, passwordSchema } from './auth.js';

const specialtySchema = z.string().trim().min(2).max(100);

export const createProfessionalSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
    specialty: specialtySchema.optional(),
  })
  .strict();

export const updateProfessionalSchema = z
  .object({
    name: nameSchema.optional(),
    specialty: specialtySchema.nullable().optional(),
    active: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, { message: 'Informe ao menos um campo' });

export const listProfessionalsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  active: z.enum(['true', 'false']).optional(),
  specialty: z.string().trim().max(100).optional(), // igual (sem diferenciar maiúsculas) à especialidade
});
