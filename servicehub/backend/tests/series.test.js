import { describe, expect, it } from 'vitest';
import { buildSeries, listBuckets, mergeMovements } from '../src/utils/series.js';
import { buildProfessionalMetrics } from '../src/utils/professionalMetrics.js';

const TZ = 'America/Sao_Paulo'; // UTC-3, sem horário de verão

describe('listBuckets', () => {
  it('lista um balde por dia, no fuso da empresa (fim do período é exclusivo)', () => {
    // 2026-12-01 00:00 até 2026-12-04 00:00 em São Paulo = 3 dias
    const from = new Date('2026-12-01T03:00:00.000Z');
    const to = new Date('2026-12-04T03:00:00.000Z');
    expect(listBuckets(from, to, TZ, 'day')).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
  });

  it('usa o dia local: 01:00 UTC ainda é o dia anterior em São Paulo', () => {
    const from = new Date('2026-12-02T01:00:00.000Z'); // 01/12 22:00 local
    const to = new Date('2026-12-02T12:00:00.000Z'); // 02/12 09:00 local
    expect(listBuckets(from, to, TZ, 'day')).toEqual(['2026-12-01', '2026-12-02']);
  });

  it('lista meses, inclusive atravessando o ano', () => {
    const from = new Date('2026-11-15T12:00:00.000Z');
    const to = new Date('2027-02-10T12:00:00.000Z');
    expect(listBuckets(from, to, TZ, 'month')).toEqual(['2026-11-01', '2026-12-01', '2027-01-01', '2027-02-01']);
  });

  it('um período de um único instante ainda gera um balde', () => {
    const from = new Date('2026-12-03T15:00:00.000Z');
    const to = new Date('2026-12-03T15:00:01.000Z');
    expect(listBuckets(from, to, TZ, 'day')).toEqual(['2026-12-03']);
  });
});

describe('buildSeries', () => {
  const buckets = ['2026-12-01', '2026-12-02', '2026-12-03'];

  it('preenche zeros, soma em centavos e calcula receita e lucro', () => {
    const points = buildSeries({
      buckets,
      entryRows: [{ bucket: '2026-12-01', received: '100.10', refunded: '0.00' }, { bucket: '2026-12-03', received: '50.20', refunded: '10.10' }],
      expenseRows: [{ bucket: '2026-12-01', total: '30.05' }, { bucket: '2026-12-02', total: '5.00' }],
    });
    expect(points).toEqual([
      { date: '2026-12-01', received: '100.10', refunded: '0.00', revenue: '100.10', expenses: '30.05', profit: '70.05' },
      { date: '2026-12-02', received: '0.00', refunded: '0.00', revenue: '0.00', expenses: '5.00', profit: '-5.00' },
      { date: '2026-12-03', received: '50.20', refunded: '10.10', revenue: '40.10', expenses: '0.00', profit: '40.10' },
    ]);
  });

  it('ignora linhas de baldes fora da lista e funciona sem nenhuma movimentação', () => {
    expect(buildSeries({ buckets: ['2026-12-01'], entryRows: [{ bucket: '2030-01-01', received: '9.00', refunded: '0' }], expenseRows: [] })).toEqual([
      { date: '2026-12-01', received: '0.00', refunded: '0.00', revenue: '0.00', expenses: '0.00', profit: '0.00' },
    ]);
  });

  it('não acumula erro de ponto flutuante (0.1 + 0.2)', () => {
    const [p] = buildSeries({
      buckets: ['2026-12-01'],
      entryRows: [{ bucket: '2026-12-01', received: '0.30', refunded: '0.00' }],
      expenseRows: [{ bucket: '2026-12-01', total: '0.10' }, { bucket: '2026-12-01', total: '0.20' }],
    });
    expect(p.profit).toBe('0.00');
  });
});

describe('mergeMovements', () => {
  const mk = (id, date) => ({ id, date: new Date(date) });
  const entries = [mk('entry-1', '2026-12-03T10:00:00Z'), mk('entry-2', '2026-12-01T10:00:00Z')];
  const expenses = [mk('expense-1', '2026-12-02T10:00:00Z'), mk('expense-2', '2026-12-04T10:00:00Z')];

  it('ordena as duas fontes juntas, da mais recente para a mais antiga', () => {
    expect(mergeMovements(entries, expenses, { order: 'desc' }).map((m) => m.id)).toEqual(['expense-2', 'entry-1', 'expense-1', 'entry-2']);
  });

  it('ordem crescente e paginação', () => {
    expect(mergeMovements(entries, expenses, { order: 'asc', page: 2, pageSize: 3 }).map((m) => m.id)).toEqual(['expense-2']);
  });

  it('empate de data é resolvido pelo id (resultado estável)', () => {
    const a = [mk('b', '2026-12-01T10:00:00Z')];
    const b = [mk('a', '2026-12-01T10:00:00Z')];
    expect(mergeMovements(a, b, { order: 'desc' }).map((m) => m.id)).toEqual(['a', 'b']);
  });
});

describe('buildProfessionalMetrics', () => {
  it('calcula totais, comparecimento, valor concluído e agenda de hoje; quem não tem atendimento fica zerado', () => {
    const result = buildProfessionalMetrics({
      professionalIds: ['p1', 'p2'],
      statusRows: [
        { professionalId: 'p1', status: 'COMPLETED', count: 8 },
        { professionalId: 'p1', status: 'NO_SHOW', count: 2 },
        { professionalId: 'p1', status: 'CANCELLED', count: 5 },
        { professionalId: 'p9', status: 'COMPLETED', count: 99 }, // profissional desconhecido é ignorado
      ],
      valueRows: [{ professionalId: 'p1', value: '400.50' }, { professionalId: 'p1', value: '0.10' }],
      todayRows: [
        { professionalId: 'p1', status: 'COMPLETED', count: 2 },
        { professionalId: 'p1', status: 'CONFIRMED', count: 3 },
        { professionalId: 'p1', status: 'CANCELLED', count: 4 },
      ],
    });
    expect(result[0]).toEqual({
      professionalId: 'p1', total: 15, completed: 8, noShow: 2, cancelled: 5,
      attendanceRate: 80, completedValue: '400.60', today: { total: 5, completed: 2 },
    });
    expect(result[1]).toEqual({
      professionalId: 'p2', total: 0, completed: 0, noShow: 0, cancelled: 0,
      attendanceRate: null, completedValue: '0.00', today: { total: 0, completed: 0 },
    });
    expect(result).toHaveLength(2);
  });
});
