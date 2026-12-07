import { fromCents, toCents } from './money.js';

// Percentual com 1 casa decimal; null quando não há base de cálculo.
const percent = (part, whole) => (whole === 0 ? null : Math.round((part / whole) * 1000) / 10);

// Monta os números de cada profissional a partir das linhas agrupadas do banco.
//  professionalIds: todos os profissionais da empresa (quem não tem atendimento aparece com zeros)
//  statusRows:  [{ professionalId, status, count }]  atendimentos do período
//  valueRows:   [{ professionalId, value }]          soma dos preços dos CONCLUÍDOS do período ("12.34")
//  todayRows:   [{ professionalId, status, count }]  atendimentos de hoje
// "Valor concluído" = soma dos preços dos atendimentos concluídos. NÃO é o valor recebido (isso é do financeiro).
export function buildProfessionalMetrics({ professionalIds, statusRows, valueRows, todayRows }) {
  const metrics = new Map(
    professionalIds.map((id) => [
      id,
      { professionalId: id, total: 0, completed: 0, noShow: 0, cancelled: 0, completedCents: 0, todayTotal: 0, todayCompleted: 0 },
    ])
  );

  for (const row of statusRows) {
    const m = metrics.get(row.professionalId);
    if (!m) continue;
    m.total += row.count;
    if (row.status === 'COMPLETED') m.completed += row.count;
    if (row.status === 'NO_SHOW') m.noShow += row.count;
    if (row.status === 'CANCELLED') m.cancelled += row.count;
  }
  for (const row of valueRows) {
    const m = metrics.get(row.professionalId);
    if (m) m.completedCents += toCents(row.value);
  }
  for (const row of todayRows) {
    const m = metrics.get(row.professionalId);
    if (!m) continue;
    // O que está marcado para hoje, sem contar cancelados.
    if (row.status !== 'CANCELLED') m.todayTotal += row.count;
    if (row.status === 'COMPLETED') m.todayCompleted += row.count;
  }

  return [...metrics.values()].map((m) => ({
    professionalId: m.professionalId,
    total: m.total,
    completed: m.completed,
    noShow: m.noShow,
    cancelled: m.cancelled,
    // Comparecimento: dos atendimentos que "deveriam ter acontecido" (concluídos + faltas), quantos compareceram.
    attendanceRate: percent(m.completed, m.completed + m.noShow),
    completedValue: fromCents(m.completedCents),
    today: { total: m.todayTotal, completed: m.todayCompleted },
  }));
}
