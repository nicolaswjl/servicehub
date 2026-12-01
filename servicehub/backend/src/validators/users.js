import { z } from 'zod';
import { emailSchema, nameSchema, passwordSchema } from './auth.js';

const roleSchema = z.enum(['ADMIN', 'PROFESSIONAL', 'CLIENT']);

export const idParamSchema = z.object({ id: z.string().uuid('ID inválido') });

export const createUserSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
    role: roleSchema,
  })
  .strict();

export const updateUserSchema = z
  .object({
    name: nameSchema.optional(),
    role: roleSchema.optional(),
    active: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, { message: 'Informe ao menos um campo' });

export const listUsersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  role: roleSchema.optional(),
  active: z.enum(['true', 'false']).optional(),
});

// O administrador define uma senha nova para outro usuário (ex.: quem esqueceu a senha).
export const resetPasswordSchema = z.object({ newPassword: passwordSchema }).strict();
