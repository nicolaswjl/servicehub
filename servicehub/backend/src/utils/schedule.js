// Regras puras de agenda (sem banco de dados), fáceis de testar.

// Os horários de início são oferecidos de 15 em 15 minutos.
export const SLOT_STEP_MINUTES = 15;

// Agendamentos nestes status OCUPAM o horário do profissional.
// Cancelado e "não compareceu" liberam o horário.
export const BLOCKING_STATUSES = ['SCHEDULED', 'CONFIRMED', 'IN_PROGRESS', 'COMPLETED'];

// Não aceitamos reservas com mais de 1 ano de antecedência.
export const MAX_ADVANCE_DAYS = 365;

// Janelas de atendimento de um dia: o expediente menos o intervalo (almoço).
// Retorna pares [inicio, fim] em minutos.
export function windowsOf(workingHours) {
  if (!workingHours) return [];
  const { startMinute, endMinute, breakStartMinute, breakEndMinute } = workingHours;
  if (breakStartMinute == null || breakEndMinute == null) return [[startMinute, endMinute]];
  return [
    [startMinute, breakStartMinute],
    [breakEndMinute, endMinute],
  ].filter(([from, to]) => to > from);
}

// Todos os minutos de início possíveis para um serviço dessa duração.
// O atendimento precisa caber inteiro dentro de uma janela.
export function candidateStarts(workingHours, durationMinutes) {
  const starts = [];
  for (const [from, to] of windowsOf(workingHours)) {
    for (let start = from; start + durationMinutes <= to; start += SLOT_STEP_MINUTES) {
      starts.push(start);
    }
  }
  return starts;
}

// Dois períodos [aStart, aEnd) e [bStart, bEnd) se sobrepõem?
// Se um termina exatamente quando o outro começa, NÃO há sobreposição.
export function overlaps(aStart, aEnd, bStart, bEnd) {
  return aStart < bEnd && aEnd > bStart;
}
