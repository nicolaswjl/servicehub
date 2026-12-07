import { endOfDayISO, startOfDayISO, todayInput } from './format.js';

export const PRESETS = [
  { key: 'today', label: 'Hoje' },
  { key: '7d', label: '7 dias' },
  { key: '30d', label: '30 dias' },
  { key: 'month', label: 'Mês atual' },
  { key: 'year', label: 'Ano atual' },
  { key: 'custom', label: 'Personalizado' },
];

const pad = (n) => String(n).padStart(2, '0');
const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// Datas (AAAA-MM-DD, ambas INCLUSIVAS) de cada atalho de período.
export function presetRange(key, now = new Date()) {
  const today = fmt(now);
  if (key === 'today') return { from: today, to: today };
  if (key === '7d') return { from: todayInput(-6), to: today };
  if (key === '30d') return { from: todayInput(-29), to: today };
  if (key === 'month') return { from: fmt(new Date(now.getFullYear(), now.getMonth(), 1)), to: today };
  if (key === 'year') return { from: fmt(new Date(now.getFullYear(), 0, 1)), to: today };
  return { from: today, to: today };
}

// Período imediatamente anterior, com o mesmo número de dias (para comparar "este período x o anterior").
export function previousRange({ from, to }) {
  const start = new Date(`${from}T00:00:00`);
  const end = new Date(`${to}T00:00:00`);
  const days = Math.round((end - start) / 86400000) + 1;
  const prevEnd = new Date(start);
  prevEnd.setDate(prevEnd.getDate() - 1);
  const prevStart = new Date(prevEnd);
  prevStart.setDate(prevStart.getDate() - (days - 1));
  return { from: fmt(prevStart), to: fmt(prevEnd) };
}

export const daysIn = ({ from, to }) => Math.round((new Date(`${to}T00:00:00`) - new Date(`${from}T00:00:00`)) / 86400000) + 1;

// Parâmetros da API (instantes ISO; o fim é exclusivo, por isso somamos 1 dia).
export const apiRange = ({ from, to }) => ({ from: startOfDayISO(from), to: endOfDayISO(to) });
