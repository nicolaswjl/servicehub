import { describe, it, expect } from 'vitest';
import { checkEntry, computePaymentStatus, fromCents, toCents } from '../src/utils/money.js';
import { resolvePeriod } from '../src/utils/period.js';

// Testes unitários: não precisam de banco de dados.
describe('dinheiro em centavos', () => {
  it('converte sem erro de ponto flutuante', () => {
    expect(toCents(0.1) + toCents(0.2)).toBe(30);
    expect(toCents('19.90')).toBe(1990);
    expect(toCents({ toString: () => '123.45' })).toBe(12345); // simula o Decimal do Prisma
    expect(fromCents(1990)).toBe('19.90');
    expect(fromCents(5)).toBe('0.05');
    expect(fromCents(-7050)).toBe('-70.50');
    expect(fromCents(0)).toBe('0.00');
  });
});

describe('status do pagamento', () => {
  const due = 5000;
  it('Pendente quando nada foi recebido', () => {
    expect(computePaymentStatus({ dueCents: due, receivedCents: 0, refundedCents: 0 })).toBe('PENDING');
  });
  it('Parcial enquanto o saldo líquido é menor que o devido', () => {
    expect(computePaymentStatus({ dueCents: due, receivedCents: 2000, refundedCents: 0 })).toBe('PARTIAL');
  });
  it('Pago quando o saldo líquido alcança o devido', () => {
    expect(computePaymentStatus({ dueCents: due, receivedCents: 5000, refundedCents: 0 })).toBe('PAID');
    expect(computePaymentStatus({ dueCents: due, receivedCents: 2000 + 3000, refundedCents: 0 })).toBe('PAID');
  });
  it('estorno parcial de um pago volta para Parcial', () => {
    expect(computePaymentStatus({ dueCents: due, receivedCents: 5000, refundedCents: 1000 })).toBe('PARTIAL');
  });
  it('estorno total vira Estornado', () => {
    expect(computePaymentStatus({ dueCents: due, receivedCents: 5000, refundedCents: 5000 })).toBe('REFUNDED');
    expect(computePaymentStatus({ dueCents: due, receivedCents: 2000, refundedCents: 2000 })).toBe('REFUNDED');
  });
  it('recebimento depois de um estorno total volta a contar', () => {
    expect(computePaymentStatus({ dueCents: due, receivedCents: 5000 + 5000, refundedCents: 5000 })).toBe('PAID');
    expect(computePaymentStatus({ dueCents: due, receivedCents: 5000 + 1000, refundedCents: 5000 })).toBe('PARTIAL');
  });
  it('valor devido zero nasce Pago', () => {
    expect(computePaymentStatus({ dueCents: 0, receivedCents: 0, refundedCents: 0 })).toBe('PAID');
  });
});

describe('validação de lançamentos', () => {
  it('recebimento não pode passar do que falta', () => {
    expect(checkEntry({ type: 'RECEIPT', amountCents: 5000, dueCents: 5000, netCents: 0 })).toBeNull();
    expect(checkEntry({ type: 'RECEIPT', amountCents: 3000, dueCents: 5000, netCents: 2000 })).toBeNull();
    expect(checkEntry({ type: 'RECEIPT', amountCents: 3001, dueCents: 5000, netCents: 2000 })).toMatch(/ultrapassa/);
    expect(checkEntry({ type: 'RECEIPT', amountCents: 1, dueCents: 5000, netCents: 5000 })).toMatch(/ultrapassa/);
    expect(checkEntry({ type: 'RECEIPT', amountCents: 1, dueCents: 0, netCents: 0 })).toMatch(/ultrapassa/);
  });
  it('estorno não pode passar do que foi recebido', () => {
    expect(checkEntry({ type: 'REFUND', amountCents: 5000, dueCents: 5000, netCents: 5000 })).toBeNull();
    expect(checkEntry({ type: 'REFUND', amountCents: 5001, dueCents: 5000, netCents: 5000 })).toMatch(/maior que o valor recebido/);
    expect(checkEntry({ type: 'REFUND', amountCents: 1, dueCents: 5000, netCents: 0 })).toMatch(/maior que o valor recebido/);
  });
  it('valor zero ou negativo é recusado', () => {
    expect(checkEntry({ type: 'RECEIPT', amountCents: 0, dueCents: 5000, netCents: 0 })).toMatch(/maior que zero/);
    expect(checkEntry({ type: 'REFUND', amountCents: -5, dueCents: 5000, netCents: 5000 })).toMatch(/maior que zero/);
  });
});

describe('período', () => {
  it('usa os últimos 30 dias por padrão e valida limites', () => {
    const { from, to } = resolvePeriod({});
    expect(Math.round((to - from) / 86400000)).toBe(30);
    expect(() => resolvePeriod({ from: new Date('2026-02-01'), to: new Date('2026-01-01') })).toThrow();
    expect(() => resolvePeriod({ from: new Date('2024-01-01'), to: new Date('2026-01-01') })).toThrow();
    const ok = resolvePeriod({ from: new Date('2026-01-01'), to: new Date('2026-02-01') });
    expect(ok.to.toISOString()).toBe('2026-02-01T00:00:00.000Z');
  });
});
