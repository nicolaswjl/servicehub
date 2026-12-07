// Funções de calendário (sem bibliotecas). Datas são objetos Date no fuso do navegador.
export const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const WEEKDAYS_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

const pad = (n) => String(n).padStart(2, '0');
export const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; // AAAA-MM-DD local
export const fromKey = (key) => new Date(`${key}T00:00:00`);
export const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d, n) => { const x = startOfDay(d); x.setDate(x.getDate() + n); return x; };
export const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);
export const sameDay = (a, b) => toKey(a) === toKey(b);
// Semana de segunda a domingo.
export const startOfWeek = (d) => { const x = startOfDay(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
export const minutesOfDay = (d) => d.getHours() * 60 + d.getMinutes();
export const hhmm = (minutes) => `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
export const timeLabel = (iso) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

// 42 dias (6 semanas) que cobrem o mês, começando na segunda.
export function monthGrid(anchor) {
  const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  const start = startOfWeek(first);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

// Intervalo [from, to) a carregar para cada visão.
export function visibleRange(view, anchor) {
  if (view === 'day') return { from: startOfDay(anchor), to: addDays(anchor, 1) };
  if (view === 'week') { const s = startOfWeek(anchor); return { from: s, to: addDays(s, 7) }; }
  const grid = monthGrid(anchor);
  return { from: grid[0], to: addDays(grid[41], 1) };
}

export function titleFor(view, anchor) {
  if (view === 'month') return `${MONTHS[anchor.getMonth()]} de ${anchor.getFullYear()}`;
  if (view === 'day') return anchor.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const s = startOfWeek(anchor);
  const e = addDays(s, 6);
  const sameMonth = s.getMonth() === e.getMonth();
  return sameMonth
    ? `${s.getDate()} – ${e.getDate()} de ${MONTHS[e.getMonth()]} de ${e.getFullYear()}`
    : `${s.getDate()} de ${MONTHS[s.getMonth()]} – ${e.getDate()} de ${MONTHS[e.getMonth()]} de ${e.getFullYear()}`;
}

// Quando eventos se sobrepõem no mesmo dia (profissionais diferentes), eles dividem a largura da coluna.
// events: [{ id, startMin, endMin }]  ->  Map(id -> { col, cols })
export function layoutOverlaps(events) {
  const sorted = [...events].sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const result = new Map();
  let cluster = [];
  let clusterEnd = -1;

  const flush = () => {
    const columnsEnd = [];
    for (const ev of cluster) {
      let col = columnsEnd.findIndex((end) => end <= ev.startMin);
      if (col === -1) { col = columnsEnd.length; columnsEnd.push(ev.endMin); } else columnsEnd[col] = ev.endMin;
      result.set(ev.id, { col, cols: 0 });
    }
    for (const ev of cluster) result.get(ev.id).cols = columnsEnd.length;
    cluster = [];
    clusterEnd = -1;
  };

  for (const ev of sorted) {
    if (cluster.length > 0 && ev.startMin >= clusterEnd) flush();
    cluster.push(ev);
    clusterEnd = Math.max(clusterEnd, ev.endMin);
  }
  if (cluster.length > 0) flush();
  return result;
}

// Faixas do dia FORA do expediente (início/fim do dia e intervalo), em minutos, para desenhar o fundo hachurado.
// day: { start, end, breakStart, breakEnd } em "HH:MM" ou undefined (não trabalha)
const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export function offHoursBands(day, gridStart, gridEnd) {
  if (!day) return [{ from: gridStart, to: gridEnd, label: 'Não atende' }];
  const bands = [];
  const s = toMin(day.start);
  const e = toMin(day.end);
  if (s > gridStart) bands.push({ from: gridStart, to: Math.min(s, gridEnd), label: '' });
  if (e < gridEnd) bands.push({ from: Math.max(e, gridStart), to: gridEnd, label: '' });
  if (day.breakStart && day.breakEnd) bands.push({ from: Math.max(toMin(day.breakStart), gridStart), to: Math.min(toMin(day.breakEnd), gridEnd), label: 'Intervalo' });
  return bands.filter((b) => b.to > b.from);
}
