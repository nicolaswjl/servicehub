// Fluxo de status de um agendamento (máquina de estados).
//
//   Agendado ──► Confirmado ──► Em andamento ──► Concluído
//       │            │
//       │            ├──► Não compareceu
//       └────────────┴──► Cancelado
//
// Qualquer transição que não esteja aqui é inválida (a API responde 409).
// (Remarcar mantém o agendamento vivo e volta para "Agendado"; isso é tratado à parte.)
export const TRANSITIONS = {
  SCHEDULED: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['IN_PROGRESS', 'CANCELLED', 'NO_SHOW'],
  IN_PROGRESS: ['COMPLETED'],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

export const STATUS_LABELS = {
  SCHEDULED: 'Agendado',
  CONFIRMED: 'Confirmado',
  IN_PROGRESS: 'Em andamento',
  COMPLETED: 'Concluído',
  CANCELLED: 'Cancelado',
  NO_SHOW: 'Não compareceu',
};

export const canTransition = (from, to) => (TRANSITIONS[from] ?? []).includes(to);

// O atendimento só pode ser iniciado a partir de 60 minutos antes do horário marcado.
export const EARLY_START_MINUTES = 60;
