import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { MONTHS, WEEKDAYS_SHORT, addMonths, monthGrid, sameDay, startOfWeek, toKey } from '../../utils/calendar.js';

// Calendário pequeno para pular entre datas. Na visão semanal destaca a semana inteira.
export default function MiniCalendar({ selected, view, onSelect }) {
  const [shown, setShown] = useState(new Date(selected.getFullYear(), selected.getMonth(), 1));
  const today = new Date();

  // Se a data escolhida mudar por fora (botões "Hoje", setas), o mini calendário acompanha.
  useEffect(() => { setShown(new Date(selected.getFullYear(), selected.getMonth(), 1)); }, [selected]);

  const weekStartKey = toKey(startOfWeek(selected));
  const inSelectedWeek = (d) => view === 'week' && toKey(startOfWeek(d)) === weekStartKey;

  return (
    <div className="card mini">
      <div className="mini-head">
        <strong>{MONTHS[shown.getMonth()]} {shown.getFullYear()}</strong>
        <span style={{ display: 'flex', gap: 4 }}>
          <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setShown(addMonths(shown, -1))} aria-label="Mês anterior"><ChevronLeft size={16} /></button>
          <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setShown(addMonths(shown, 1))} aria-label="Próximo mês"><ChevronRight size={16} /></button>
        </span>
      </div>
      <div className="mini-grid" role="grid">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => <div key={d} className="mini-dow">{WEEKDAYS_SHORT[d]}</div>)}
        {monthGrid(shown).map((d) => {
          const classes = ['mini-day'];
          if (d.getMonth() !== shown.getMonth()) classes.push('other');
          if (sameDay(d, today)) classes.push('today');
          if (inSelectedWeek(d)) classes.push('range');
          if (sameDay(d, selected)) classes.push('selected');
          return <button key={toKey(d)} className={classes.join(' ')} onClick={() => onSelect(d)} aria-label={d.toLocaleDateString('pt-BR', { dateStyle: 'long' })}>{d.getDate()}</button>;
        })}
      </div>
    </div>
  );
}
