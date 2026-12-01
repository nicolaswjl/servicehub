import { AppError } from './AppError.js';

const DAY_MS = 86400000;

// Período de consulta. Sem datas, usa os últimos 30 dias até agora. Máximo de 366 dias.
export function resolvePeriod({ from, to }, { defaultDays = 30, maxDays = 366 } = {}) {
  const periodTo = to ?? new Date();
  const periodFrom = from ?? new Date(periodTo.getTime() - defaultDays * DAY_MS);
  if (periodFrom >= periodTo) throw new AppError(400, 'O início do período deve ser anterior ao fim');
  if (periodTo.getTime() - periodFrom.getTime() > maxDays * DAY_MS) {
    throw new AppError(400, `O período pode ter no máximo ${maxDays} dias`);
  }
  return { from: periodFrom, to: periodTo };
}
