export const STATUS_LABELS = {
  SCHEDULED: 'Agendado',
  CONFIRMED: 'Confirmado',
  IN_PROGRESS: 'Em andamento',
  COMPLETED: 'Concluído',
  CANCELLED: 'Cancelado',
  NO_SHOW: 'Não compareceu',
};

export const ROLE_LABELS = { ADMIN: 'Administrador', PROFESSIONAL: 'Profissional', CLIENT: 'Cliente' };

export const METHOD_LABELS = {
  CASH: 'Dinheiro',
  PIX: 'PIX',
  CREDIT_CARD: 'Cartão de crédito',
  DEBIT_CARD: 'Cartão de débito',
  BANK_TRANSFER: 'Transferência',
  OTHER: 'Outro',
};

export const PAYMENT_STATUS_LABELS = { PENDING: 'Pendente', PARTIAL: 'Parcial', PAID: 'Pago', REFUNDED: 'Estornado' };
export const ENTRY_TYPE_LABELS = { RECEIPT: 'Recebimento', REFUND: 'Estorno' };
export const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

// A API manda valores em texto ("49.90"). Intl só formata, não calcula.
export const money = (value) =>
  Number(value ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const dateTime = (iso) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—';

export const dateOnly = (iso) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '—');

// "AAAA-MM-DD" (campo de data) -> ISO com fuso, no início/fim do dia no fuso do navegador.
export const startOfDayISO = (yyyyMmDd) => (yyyyMmDd ? new Date(`${yyyyMmDd}T00:00:00`).toISOString() : undefined);
export const endOfDayISO = (yyyyMmDd) => {
  if (!yyyyMmDd) return undefined;
  const d = new Date(`${yyyyMmDd}T00:00:00`);
  d.setDate(d.getDate() + 1); // o fim da API é exclusivo
  return d.toISOString();
};

export const todayInput = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

// Remove chaves vazias antes de montar a query string.
export const cleanParams = (obj) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== '' && v !== undefined && v !== null));

// Converte "49,90" ou "49.90" para número (ou NaN).
export const parseMoneyInput = (text) => Number(String(text).trim().replace(',', '.'));
