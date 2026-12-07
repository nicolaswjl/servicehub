import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';

// Cartão de indicador: ícone colorido, rótulo, valor e (opcional) variação em relação ao período anterior.
// delta = { pct: número, goodWhenUp: boolean } ou null (sem comparação possível: não mostra nada).
export default function KpiCard({ icon: Icon, tone = 'blue', label, value, hint, delta }) {
  let badge = null;
  if (delta && Number.isFinite(delta.pct)) {
    const up = delta.pct > 0;
    const flat = delta.pct === 0;
    const good = flat ? null : up === delta.goodWhenUp;
    const Arrow = flat ? Minus : up ? ArrowUpRight : ArrowDownRight;
    badge = (
      <span className={`delta ${flat ? 'flat' : good ? 'good' : 'bad'}`}>
        <Arrow size={12} />
        {Math.abs(delta.pct).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%
      </span>
    );
  }
  return (
    <div className="card kpi">
      <div className="kpi-top">
        {Icon && <span className={`kpi-icon tone-${tone}`}><Icon size={20} /></span>}
        <span className="kpi-label">{label}</span>
      </div>
      <div className="kpi-value">{value}</div>
      {(badge || hint) && <div className="kpi-foot">{badge}{hint}</div>}
    </div>
  );
}

// Variação percentual entre dois valores. Sem base de comparação (anterior = 0), devolve null.
export function percentChange(current, previous) {
  const cur = Number(current);
  const prev = Number(previous);
  if (!Number.isFinite(cur) || !Number.isFinite(prev) || prev === 0) return null;
  return ((cur - prev) / Math.abs(prev)) * 100;
}
