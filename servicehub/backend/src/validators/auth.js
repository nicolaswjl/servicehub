import { z } from 'zod';

const email = z.string().trim().toLowerCase().email('E-mail inválido').max(160);
const name = z.string().trim().min(2, 'Nome muito curto').max(120);

// bcrypt só considera os primeiros 72 bytes, por isso o limite máximo.
export const passwordSchema = z
  .string()
  .min(8, 'A senha deve ter pelo menos 8 caracteres')
  .max(72, 'A senha deve ter no máximo 72 caracteres')
  .regex(/[A-Za-z]/, 'A senha deve ter ao menos uma letra')
  .regex(/[0-9]/, 'A senha deve ter ao menos um número');

const slug = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(40)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Use apenas letras minúsculas, números e hífen');

// .strict() rejeita campos extras. Assim, enviar "role" no cadastro público gera erro 400.
export const registerCompanySchema = z
  .object({
    companyName: z.string().trim().min(2).max(120),
    slug,
    name,
    email,
    password: passwordSchema,
  })
  .strict();

export const registerClientSchema = z
  .object({
    companySlug: slug,
    name,
    email,
    password: passwordSchema,
  })
  .strict();

export const loginSchema = z
  .object({
    companySlug: slug,
    email,
    password: z.string().min(1).max(72),
  })
  .strict();

export const refreshSchema = z
  .object({ refreshToken: z.string().min(20).max(300) })
  .strict();

// Troca da própria senha: exige a senha atual (mesmo com o token roubado, não dá para trocar a senha).
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1).max(72),
    newPassword: passwordSchema,
  })
  .strict()
  .refine((d) => d.currentPassword !== d.newPassword, { message: 'A nova senha deve ser diferente da atual', path: ['newPassword'] });

export { email as emailSchema, name as nameSchema };
