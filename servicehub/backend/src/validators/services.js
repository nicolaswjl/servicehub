import { z } from 'zod';

const uuid = z.string().uuid('ID inválido');
const nameSchema = z.string().trim().min(2, 'Nome muito curto').max(120);

// Preço em reais, com no máximo 2 casas decimais. Ex.: 49.9 ou 120.
const priceSchema = z
  .number({ invalid_type_error: 'Preço deve ser um número' })
  .min(0, 'Preço não pode ser negativo')
  .max(99999999.99, 'Preço muito alto')
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Use no máximo 2 casas decimais');

// Duração em minutos (de 5 minutos a 12 horas).
const durationSchema = z.number().int('Duração deve ser um número inteiro de minutos').min(5).max(720);

// Só aceitamos http/https (bloqueia "javascript:" e semelhantes).
const imageUrlSchema = z
  .string()
  .trim()
  .max(500)
  .url('URL inválida')
  .refine((u) => /^https?:\/\//i.test(u), 'A URL deve começar com http:// ou https://');

const descriptionSchema = z.string().trim().max(1000);

const nonEmpty = (data) => Object.keys(data).length > 0;

// ----- Categorias -----
export const createCategorySchema = z.object({ name: nameSchema }).strict();

export const updateCategorySchema = z
  .object({ name: nameSchema.optional(), active: z.boolean().optional() })
  .strict()
  .refine(nonEmpty, { message: 'Informe ao menos um campo' });

export const listCategoriesQuerySchema = z.object({
  active: z.enum(['true', 'false']).optional(),
});

// ----- Serviços -----
export const createServiceSchema = z
  .object({
    name: nameSchema,
    description: descriptionSchema.optional(),
    price: priceSchema,
    durationMinutes: durationSchema,
    categoryId: uuid.optional(),
    imageUrl: imageUrlSchema.optional(),
  })
  .strict();

// null apaga o campo (descrição, categoria, imagem); ausente mantém.
export const updateServiceSchema = z
  .object({
    name: nameSchema.optional(),
    description: descriptionSchema.nullable().optional(),
    price: priceSchema.optional(),
    durationMinutes: durationSchema.optional(),
    categoryId: uuid.nullable().optional(),
    imageUrl: imageUrlSchema.nullable().optional(),
    active: z.boolean().optional(),
  })
  .strict()
  .refine(nonEmpty, { message: 'Informe ao menos um campo' });

export const listServicesQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().max(100).optional(),
  categoryId: uuid.optional(),
  professionalId: uuid.optional(),
  active: z.enum(['true', 'false']).optional(),
});

// ----- Vínculo serviço <-> profissional (substitui o conjunto inteiro) -----
export const setServiceProfessionalsSchema = z
  .object({ professionalIds: z.array(uuid).max(200) })
  .strict();

export const setProfessionalServicesSchema = z
  .object({ serviceIds: z.array(uuid).max(200) })
  .strict();
