import { addDays, getZonedParts, toDateString } from './timezone.js';
import { fromCents, toCents } from './money.js';

// Rótulos dos "baldes" (dias ou meses) que o período cobre, no fuso da empresa.
// Dia -> "2026-12-03"; mês -> "2026-12-01" (sempre o dia 1). Serve para os gráficos não terem "buracos":
// dia sem movimentação aparece com zero em vez de sumir.
export function listBuckets(from, to, timeZone, granularity) {
  const first = toDateString(getZonedParts(from, timeZone));
  const last = toDateString(getZonedParts(new Date(to.getTime() - 1), timeZone)); // "to" é exclusivo
  const out = [];

  if (granularity === 'month') {
    let [year, month] = first.split('-').map(Number);
    const [lastYear, lastMonth] = last.split('-').map(Number);
    while (year < lastYear || (year === lastYear && month <= lastMonth)) {
      out.push(`${year}-${String(month).padStart(2, '0')}-01`);
      month += 1;
      if (month > 12) {
        month = 1;
        year += 1;
      }
    }
  } else {
    for (let day = first; day <= last; day = addDays(day, 1)) out.push(day);
  }
  return out;
}

// Junta o que o banco devolveu (só os baldes que tiveram movimento) com a lista completa de baldes.
// entryRows: [{ bucket, received, refunded }]   expenseRows: [{ bucket, total }]  (valores em texto "12.34")
// Toda a conta é feita em centavos inteiros.
export function buildSeries({ buckets, entryRows, expenseRows }) {
  const slots = new Map(buckets.map((b) => [b, { received: 0, refunded: 0, expenses: 0 }]));

  for (const row of entryRows) {
    const slot = slots.get(row.bucket);
    if (!slot) continue;
    slot.received += toCents(row.received);
    slot.refunded += toCents(row.refunded);
  }
  for (const row of expenseRows) {
    const slot = slots.get(row.bucket);
    if (slot) slot.expenses += toCents(row.total);
  }

  return buckets.map((date) => {
    const s = slots.get(date);
    const revenue = s.received - s.refunded;
    return {
      date,
      received: fromCents(s.received),
      refunded: fromCents(s.refunded),
      revenue: fromCents(revenue),
      expenses: fromCents(s.expenses),
      profit: fromCents(revenue - s.expenses),
    };
  });
}

// Histórico unificado (lançamentos + despesas). Cada lista já vem ordenada e limitada pelo banco;
// aqui ordenamos as duas juntas e recortamos a página pedida.
export function mergeMovements(entries, expenses, { order = 'desc', page = 1, pageSize = 20 } = {}) {
  const direction = order === 'asc' ? 1 : -1;
  const merged = [...entries, ...expenses].sort((a, b) => {
    const diff = new Date(a.date).getTime() - new Date(b.date).getTime();
    if (diff !== 0) return diff * direction;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return merged.slice((page - 1) * pageSize, page * pageSize);
}
