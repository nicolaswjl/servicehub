import { describe, expect, it } from 'vitest';
import { addDays, layoutOverlaps, monthGrid, offHoursBands, startOfWeek, titleFor, toKey, visibleRange } from '../utils/calendar.js';
import { previousRange, presetRange, daysIn } from '../utils/period.js';
import { percentChange } from '../components/ui/KpiCard.jsx';
import { initialsOf } from '../components/ui/Avatar.jsx';

describe('calendário', () => {
  it('a semana começa na segunda-feira', () => {
    expect(toKey(startOfWeek(new Date(2026, 11, 7)))).toBe('2026-12-07'); // segunda
    expect(toKey(startOfWeek(new Date(2026, 11, 13)))).toBe('2026-12-07'); // domingo volta para a segunda
    expect(toKey(startOfWeek(new Date(2026, 11, 9)))).toBe('2026-12-07');
  });

  it('o mês tem sempre 42 dias e começa numa segunda', () => {
    const grid = monthGrid(new Date(2026, 11, 15));
    expect(grid).toHaveLength(42);
    expect(grid[0].getDay()).toBe(1);
    expect(grid.some((d) => toKey(d) === '2026-12-01')).toBe(true);
    expect(grid.some((d) => toKey(d) === '2026-12-31')).toBe(true);
  });

  it('intervalos visíveis (o fim é exclusivo)', () => {
    const d = new Date(2026, 11, 9);
    expect(visibleRange('day', d)).toEqual({ from: new Date(2026, 11, 9), to: new Date(2026, 11, 10) });
    expect(toKey(visibleRange('week', d).from)).toBe('2026-12-07');
    expect(toKey(visibleRange('week', d).to)).toBe('2026-12-14');
    expect(addDays(new Date(2026, 11, 31), 1).getFullYear()).toBe(2027);
  });

  it('títulos por visão', () => {
    expect(titleFor('month', new Date(2026, 11, 9))).toBe('dezembro de 2026');
    expect(titleFor('week', new Date(2026, 11, 9))).toBe('7 – 13 de dezembro de 2026');
    expect(titleFor('week', new Date(2026, 11, 30))).toBe('28 de dezembro – 3 de janeiro de 2027');
  });

  it('eventos que se sobrepõem dividem a largura; os separados ficam inteiros', () => {
    const map = layoutOverlaps([
      { id: 'a', startMin: 540, endMin: 600 },
      { id: 'b', startMin: 570, endMin: 630 },
      { id: 'c', startMin: 700, endMin: 760 },
    ]);
    expect(map.get('a')).toEqual({ col: 0, cols: 2 });
    expect(map.get('b')).toEqual({ col: 1, cols: 2 });
    expect(map.get('c')).toEqual({ col: 0, cols: 1 });
  });

  it('um evento que termina exatamente quando outro começa não conta como sobreposição', () => {
    const map = layoutOverlaps([{ id: 'a', startMin: 540, endMin: 600 }, { id: 'b', startMin: 600, endMin: 660 }]);
    expect(map.get('a').cols).toBe(1);
    expect(map.get('b').cols).toBe(1);
  });

  it('faixas fora do expediente: antes, depois e intervalo', () => {
    const bands = offHoursBands({ start: '09:00', end: '18:00', breakStart: '12:00', breakEnd: '13:00' }, 480, 1200);
    expect(bands).toEqual([
      { from: 480, to: 540, label: '' }, { from: 1080, to: 1200, label: '' }, { from: 720, to: 780, label: 'Intervalo' },
    ]);
    expect(offHoursBands(undefined, 480, 1200)).toEqual([{ from: 480, to: 1200, label: 'Não atende' }]);
  });
});

describe('períodos e indicadores', () => {
  it('o período anterior tem o mesmo tamanho e termina na véspera', () => {
    expect(previousRange({ from: '2026-12-01', to: '2026-12-07' })).toEqual({ from: '2026-11-24', to: '2026-11-30' });
    expect(previousRange({ from: '2026-12-07', to: '2026-12-07' })).toEqual({ from: '2026-12-06', to: '2026-12-06' });
    expect(daysIn({ from: '2026-12-01', to: '2026-12-30' })).toBe(30);
  });

  it('atalhos de período', () => {
    const now = new Date(2026, 11, 15, 10, 0);
    expect(presetRange('today', now)).toEqual({ from: '2026-12-15', to: '2026-12-15' });
    expect(presetRange('month', now)).toEqual({ from: '2026-12-01', to: '2026-12-15' });
    expect(presetRange('year', now)).toEqual({ from: '2026-01-01', to: '2026-12-15' });
  });

  it('variação percentual: sem base de comparação não inventa número', () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(50, 100)).toBe(-50);
    expect(percentChange(10, 0)).toBeNull();
    expect(percentChange('abc', 5)).toBeNull();
  });

  it('iniciais do avatar', () => {
    expect(initialsOf('Nicolas Wilson Jesus Lopes')).toBe('NL');
    expect(initialsOf('Ana')).toBe('A');
    expect(initialsOf('')).toBe('?');
  });
});
