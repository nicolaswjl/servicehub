import { describe, it, expect } from 'vitest';
import { formatLocalDateTime, addDays, getZonedParts, minutesToTime, timeToMinutes, toDateString, weekdayOf, zonedTimeToUtc, isValidTimeZone } from '../src/utils/timezone.js';
import { candidateStarts, overlaps, windowsOf } from '../src/utils/schedule.js';

// Testes unitários: não precisam de banco de dados.
describe('fuso horário', () => {
  it('converte horário local de São Paulo (UTC-3) para UTC', () => {
    expect(zonedTimeToUtc('2026-03-02', timeToMinutes('09:00'), 'America/Sao_Paulo').toISOString()).toBe('2026-03-02T12:00:00.000Z');
  });

  it('respeita horário de verão em outros fusos', () => {
    expect(zonedTimeToUtc('2026-07-01', 9 * 60, 'America/New_York').toISOString()).toBe('2026-07-01T13:00:00.000Z');
    expect(zonedTimeToUtc('2026-01-15', 9 * 60, 'America/New_York').toISOString()).toBe('2026-01-15T14:00:00.000Z');
  });

  it('ida e volta: UTC -> local -> UTC', () => {
    const original = new Date('2026-12-01T15:30:00.000Z');
    const local = getZonedParts(original, 'America/Sao_Paulo');
    expect(local.hour).toBe(12);
    expect(local.minute).toBe(30);
    const back = zonedTimeToUtc(toDateString(local), local.hour * 60 + local.minute, 'America/Sao_Paulo');
    expect(back.toISOString()).toBe(original.toISOString());
  });

  it('um instante perto da meia-noite cai no dia local correto', () => {
    // 02:00 UTC = 23:00 do dia anterior em São Paulo
    const local = getZonedParts(new Date('2026-12-02T02:00:00.000Z'), 'America/Sao_Paulo');
    expect(toDateString(local)).toBe('2026-12-01');
  });

  it('soma dias atravessando mês e ano, e calcula o dia da semana', () => {
    expect(addDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(weekdayOf('2026-11-24')).toBe(2); // terça-feira
    expect(weekdayOf('2026-11-22')).toBe(0); // domingo
  });

  it('formata e converte horas', () => {
    expect(minutesToTime(540)).toBe('09:00');
    expect(minutesToTime(1050)).toBe('17:30');
    expect(timeToMinutes('18:00')).toBe(1080);
  });

  it('valida nomes de fuso', () => {
    expect(isValidTimeZone('America/Sao_Paulo')).toBe(true);
    expect(isValidTimeZone('Marte/Olimpo')).toBe(false);
  });
});

describe('regras de agenda', () => {
  const day = { startMinute: 540, endMinute: 1080, breakStartMinute: 720, breakEndMinute: 780 }; // 09-18, almoço 12-13

  it('divide o expediente em duas janelas por causa do intervalo', () => {
    expect(windowsOf(day)).toEqual([[540, 720], [780, 1080]]);
    expect(windowsOf({ startMinute: 540, endMinute: 1080, breakStartMinute: null, breakEndMinute: null })).toEqual([[540, 1080]]);
    expect(windowsOf(null)).toEqual([]);
  });

  it('gera inícios de 15 em 15 minutos e o atendimento cabe inteiro na janela', () => {
    const starts = candidateStarts(day, 30);
    expect(starts).toHaveLength(30);
    expect(starts[0]).toBe(540); // 09:00
    expect(starts).toContain(690); // 11:30 (termina 12:00, na hora do almoço)
    expect(starts).not.toContain(705); // 11:45 terminaria 12:15, invade o almoço
    expect(starts).not.toContain(720); // 12:00
    expect(starts).not.toContain(765); // 12:45
    expect(starts).toContain(780); // 13:00
    expect(starts[starts.length - 1]).toBe(1050); // 17:30 (termina 18:00)
  });

  it('serviço mais longo reduz os horários possíveis', () => {
    const starts = candidateStarts(day, 120);
    expect(starts).not.toContain(660); // 11:00 terminaria 13:00
    expect(starts).toContain(600); // 10:00 termina 12:00
    expect(candidateStarts(day, 600)).toEqual([]); // maior que qualquer janela
  });

  it('sobreposição: encostar não conta, invadir conta', () => {
    expect(overlaps(10, 20, 20, 30)).toBe(false);
    expect(overlaps(10, 20, 15, 25)).toBe(true);
    expect(overlaps(10, 20, 0, 10)).toBe(false);
    expect(overlaps(10, 20, 12, 14)).toBe(true);
  });
});

describe('formatLocalDateTime', () => {
  it('mostra data e hora no fuso da empresa', () => {
    expect(formatLocalDateTime(new Date('2026-12-01T12:00:00Z'), 'America/Sao_Paulo')).toBe('01/12/2026 09:00');
    expect(formatLocalDateTime(new Date('2026-12-02T02:30:00Z'), 'America/Sao_Paulo')).toBe('01/12/2026 23:30');
    expect(formatLocalDateTime(new Date('2026-12-01T00:05:00Z'), 'UTC')).toBe('01/12/2026 00:05');
  });
});
