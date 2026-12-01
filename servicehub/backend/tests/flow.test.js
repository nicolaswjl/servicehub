import { describe, it, expect } from 'vitest';
import { TRANSITIONS, canTransition, STATUS_LABELS } from '../src/utils/appointmentFlow.js';

// Testes unitários: não precisam de banco de dados.
describe('fluxo de status do agendamento', () => {
  it('permite exatamente as transições do fluxo', () => {
    expect(canTransition('SCHEDULED', 'CONFIRMED')).toBe(true);
    expect(canTransition('SCHEDULED', 'CANCELLED')).toBe(true);
    expect(canTransition('CONFIRMED', 'IN_PROGRESS')).toBe(true);
    expect(canTransition('CONFIRMED', 'CANCELLED')).toBe(true);
    expect(canTransition('CONFIRMED', 'NO_SHOW')).toBe(true);
    expect(canTransition('IN_PROGRESS', 'COMPLETED')).toBe(true);
  });

  it('recusa pulos e retrocessos', () => {
    expect(canTransition('SCHEDULED', 'IN_PROGRESS')).toBe(false);
    expect(canTransition('SCHEDULED', 'COMPLETED')).toBe(false);
    expect(canTransition('SCHEDULED', 'NO_SHOW')).toBe(false);
    expect(canTransition('CONFIRMED', 'COMPLETED')).toBe(false);
    expect(canTransition('IN_PROGRESS', 'CANCELLED')).toBe(false);
    expect(canTransition('IN_PROGRESS', 'CONFIRMED')).toBe(false);
    expect(canTransition('CONFIRMED', 'SCHEDULED')).toBe(false);
  });

  it('estados finais não têm saída', () => {
    for (const final of ['COMPLETED', 'CANCELLED', 'NO_SHOW']) {
      for (const to of Object.keys(TRANSITIONS)) expect(canTransition(final, to)).toBe(false);
    }
  });

  it('nenhum status se transforma nele mesmo e todos têm rótulo', () => {
    for (const status of Object.keys(TRANSITIONS)) {
      expect(canTransition(status, status)).toBe(false);
      expect(STATUS_LABELS[status]).toBeTruthy();
    }
    expect(canTransition('INEXISTENTE', 'CONFIRMED')).toBe(false);
  });
});
