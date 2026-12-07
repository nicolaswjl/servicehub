import { WEEKDAYS_SHORT, monthGrid, sameDay, timeLabel, toKey } from '../../utils/calendar.js';

// Visão mensal: cada dia mostra até 3 agendamentos (com a cor do status) e "+N". Clicar abre o dia.
export default function MonthView({ anchor, events, onDayClick, onEventClick }) {
  const byDay = new Map();
  for (const a of events) {
    const key = toKey(new Date(a.startsAt));
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(a);
  }
  const today = new Date();

  return (
    <div className="month" role="grid" style={{ overflowX: 'auto' }}>
      {[1, 2, 3, 4, 5, 6, 0].map((d) => <div key={d} className="month-dow">{WEEKDAYS_SHORT[d]}</div>)}
      {monthGrid(anchor).map((d) => {
        const key = toKey(d);
        const list = (byDay.get(key) || []).sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));
        const classes = ['month-cell'];
        if (d.getMonth() !== anchor.getMonth()) classes.push('other');
        if (sameDay(d, today)) classes.push('today');
        return (
          <div key={key} className={classes.join(' ')} role="gridcell" tabIndex={0}
            onClick={() => onDayClick(d)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onDayClick(d)}
            aria-label={`${d.toLocaleDateString('pt-BR', { dateStyle: 'long' })}: ${list.length} agendamento(s)`}>
            <span className="dnum">{d.getDate()}</span>
            {list.slice(0, 3).map((a) => (
              <span key={a.id} className={`chip ev-${a.status}`} onClick={(e) => { e.stopPropagation(); onEventClick(a); }} title={`${a.service.name} — ${a.client.name}`}>
                {timeLabel(a.startsAt)} {a.client.name}
              </span>
            ))}
            {list.length > 3 && <span className="more">+{list.length - 3} mais</span>}
          </div>
        );
      })}
    </div>
  );
}
