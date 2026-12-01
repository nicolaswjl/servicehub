import { z } from 'zod';
import { isValidTimeZone, timeToMinutes } from '../utils/timezone.js';

const uuid = z.string().uuid('ID inválido');

// Data e hora ISO COM fuso (ex.: 2026-12-01T09:00:00-03:00 ou ...Z). Sem fuso seria ambíguo.
// Atenção: em URLs, o "+" de um fuso positivo precisa ser escrito como %2B.
export const isoDateTime = z
  .string()
  .datetime({ offset: true, message: 'Use data e hora ISO com fuso, ex.: 2026-12-01T12:00:00Z' })
  .transform((value) => new Date(value));

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use o formato HH:MM');

const dateStringSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato AAAA-MM-DD')
  .refine((s) => {
    const [y, m, d] = s.split('-').map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  }, 'Data inválida');

// ----- Horários de trabalho -----
const daySchema = z
  .object({
    weekday: z.number().int().min(0).max(6), // 0 = domingo ... 6 = sábado
    start: timeSchema,
    end: timeSchema,
    breakStart: timeSchema.optional(),
    breakEnd: timeSchema.optional(),
  })
  .strict()
  .superRefine((day, ctx) => {
    const start = timeToMinutes(day.start);
    const end = timeToMinutes(day.end);
    if (end <= start) {
      ctx.addIssue({ code: 'custom', path: ['end'], message: 'O fim deve ser depois do início' });
    }
    const hasBreakStart = day.breakStart !== undefined;
    const hasBreakEnd = day.breakEnd !== undefined;
    if (hasBreakStart !== hasBreakEnd) {
      ctx.addIssue({ code: 'custom', path: ['breakStart'], message: 'Informe início e fim do intervalo juntos' });
    } else if (hasBreakStart && hasBreakEnd) {
      const breakStart = timeToMinutes(day.breakStart);
      const breakEnd = timeToMinutes(day.breakEnd);
      if (breakEnd <= breakStart || breakStart <= start || breakEnd >= end) {
        ctx.addIssue({ code: 'custom', path: ['breakStart'], message: 'O intervalo deve estar dentro do expediente e terminar depois de começar' });
      }
    }
  });

export const setWorkingHoursSchema = z
  .object({ days: z.array(daySchema).max(7) })
  .strict()
  .superRefine((data, ctx) => {
    const weekdays = data.days.map((d) => d.weekday);
    if (new Set(weekdays).size !== weekdays.length) {
      ctx.addIssue({ code: 'custom', path: ['days'], message: 'Dia da semana repetido' });
    }
  });

// ----- Bloqueios -----
export const createBlockedSchema = z
  .object({
    startsAt: isoDateTime,
    endsAt: isoDateTime,
    reason: z.string().trim().max(200).optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.endsAt <= data.startsAt) {
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'O fim deve ser depois do início' });
    } else if (data.endsAt.getTime() - data.startsAt.getTime() > 90 * 86400000) {
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'O bloqueio pode ter no máximo 90 dias' });
    }
  });

export const listBlockedQuerySchema = z.object({
  from: isoDateTime.optional(),
  to: isoDateTime.optional(),
});

export const blockedParamsSchema = z.object({ id: uuid, blockId: uuid });

// ----- Disponibilidade -----
export const availabilityQuerySchema = z.object({
  serviceId: uuid,
  professionalId: uuid,
  date: dateStringSchema,
});

// ----- Indicadores (período opcional; padrão: últimos 30 dias) -----
export const indicatorQuerySchema = z
  .object({ from: isoDateTime.optional(), to: isoDateTime.optional() })
  .refine((q) => !q.from || !q.to || q.from < q.to, { message: '"from" deve ser anterior a "to"', path: ['to'] });

// ----- Configurações da empresa -----
export const updateCompanySchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    timezone: z.string().trim().refine(isValidTimeZone, 'Fuso horário inválido (use nomes como America/Sao_Paulo)').optional(),
    cancellationHoursBefore: z.number().int().min(0).max(720).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, { message: 'Informe ao menos um campo' });
