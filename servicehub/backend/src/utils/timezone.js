// Funções de fuso horário usando apenas o Intl nativo do Node (sem bibliotecas externas).
//
// Conceito: no banco guardamos instantes em UTC. O expediente do profissional ("das 09:00 às 18:00")
// é horário LOCAL da empresa. Estas funções convertem entre os dois.

const formatters = new Map();

function formatter(timeZone) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(timeZone, f);
  }
  return f;
}

export function isValidTimeZone(timeZone) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone });
    return true;
  } catch {
    return false;
  }
}

const pad = (n) => String(n).padStart(2, '0');

// Data e hora de um instante, vistas no fuso informado.
export function getZonedParts(date, timeZone) {
  const parts = {};
  for (const p of formatter(timeZone).formatToParts(date)) {
    if (p.type !== 'literal') parts[p.type] = Number(p.value);
  }
  if (parts.hour === 24) parts.hour = 0;
  return parts; // { year, month, day, hour, minute, second }
}

export function toDateString({ year, month, day }) {
  return `${year}-${pad(month)}-${pad(day)}`;
}

function parseDateString(dateStr) {
  const [year, month, day] = dateStr.split('-').map(Number);
  return { year, month, day };
}

export function addDays(dateStr, days) {
  const { year, month, day } = parseDateString(dateStr);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

// 0 = domingo ... 6 = sábado (o dia da semana depende só da data, não do fuso)
export function weekdayOf(dateStr) {
  const { year, month, day } = parseDateString(dateStr);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

// Diferença (em ms) entre o relógio local do fuso e o UTC, naquele instante.
function offsetMs(timestamp, timeZone) {
  const p = getZonedParts(new Date(timestamp), timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(timestamp / 1000) * 1000;
}

// "2026-12-01" + 540 minutos (09:00) no fuso X  ->  instante UTC correspondente.
export function zonedTimeToUtc(dateStr, minutes, timeZone) {
  const { year, month, day } = parseDateString(dateStr);
  const guess = Date.UTC(year, month - 1, day) + minutes * 60000;
  const first = offsetMs(guess, timeZone);
  let utc = guess - first;
  const second = offsetMs(utc, timeZone);
  if (second !== first) utc = guess - second; // ajuste perto de mudanças de horário de verão
  return new Date(utc);
}

export const timeToMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

export const minutesToTime = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;

// "25/11/2026 14:30" no fuso informado (usado em relatórios e notificações).
export function formatLocalDateTime(date, timeZone) {
  const p = getZonedParts(date, timeZone);
  return `${pad(p.day)}/${pad(p.month)}/${p.year} ${pad(p.hour)}:${pad(p.minute)}`;
}
