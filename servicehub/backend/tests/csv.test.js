import { describe, it, expect } from 'vitest';
import { csvCell, csvMoney, toCsv } from '../src/utils/csv.js';

// Testes unitários: não precisam de banco de dados.
describe('csv', () => {
  it('escapa separador, aspas e quebras de linha', () => {
    expect(csvCell('Ana')).toBe('Ana');
    expect(csvCell('a;b')).toBe('"a;b"');
    expect(csvCell('diz "oi"')).toBe('"diz ""oi"""');
    expect(csvCell('linha1\nlinha2')).toBe('"linha1\nlinha2"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(5)).toBe('5');
  });

  it('neutraliza fórmulas (CSV injection)', () => {
    expect(csvCell('=SOMA(A1)')).toBe("'=SOMA(A1)");
    expect(csvCell('+55 11 99999')).toBe("'+55 11 99999");
    expect(csvCell('@usuario')).toBe("'@usuario");
    expect(csvCell('-cmd')).toBe("'-cmd");
  });

  it('valores monetários usam vírgula decimal, inclusive negativos', () => {
    expect(csvMoney('50.00')).toBe('50,00');
    expect(csvMoney('-70.50')).toBe('-70,50');
  });

  it('monta o arquivo com BOM, separador ";" e \\r\\n', () => {
    const out = toCsv(
      [
        { header: 'Nome', value: (r) => r.n },
        { header: 'Valor', value: (r) => r.v, money: true },
      ],
      [
        { n: '=cmd', v: '50.00' },
        { n: 'João', v: '-1.00' },
      ],
    );
    expect(out).toBe("﻿Nome;Valor\r\n'=cmd;50,00\r\nJoão;-1,00\r\n");
  });
});
