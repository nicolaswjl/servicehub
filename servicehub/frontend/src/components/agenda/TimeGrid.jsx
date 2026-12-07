import { Plus } from 'lucide-react';
import { WEEKDAYS_SHORT, hhmm, layoutOverlaps, minutesOfDay, offHoursBands, sameDay, startOfDay, timeLabel, toKey } from '../../utils/calendar.js';

const PX_PER_MIN = 1; // 60 minutos = 60 px

// Grade de horários para a visão DIA (1 coluna) e SEMANA (7 colunas).
//  days: datas das colunas        events: agendamentos já carregados (API)
//  workingHours: { [weekday]: {start,end,breakStart,breakEnd} } ou null (quando não se conhece o expediente)
//  blocked: bloqueios do profissional     freeSlots: Map(AAAA-MM-DD -> [{startsAt,endsAt,time}]) horários livres reais da API
//  canCreate: permite clicar num horário vazio para agendar
export default function TimeGrid({ days, events, workingHours, blocked, freeSlots, gridStart, gridEnd, canCreate, showProfessional, onEventClick, onSlotClick }) {
  const hours = [];
  for (let m = gridStart; m < gridEnd; m += 60) hours.push(m);
  const height = (gridEnd - gridStart) * PX_PER_MIN;
  const cols = `56px repeat(${days.length}, minmax(${days.length > 1 ? 110 : 200}px, 1fr))`;
  const now = new Date();
  const nowMin = minutesOfDay(now);

  const clickColumn = (e, day) => {
    if (!canCreate) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const minutes = gridStart + Math.floor((e.clientY - rect.top) / PX_PER_MIN / 30) * 30;
    onSlotClick(day, minutes);
  };

  return (
    <div className="tgrid">
      <div className="tgrid-head" style={{ gridTemplateColumns: cols }}>
        <div />
        {days.map((d) => (
          <div key={toKey(d)} className={sameDay(d, now) ? 'today' : ''}>
            {WEEKDAYS_SHORT[d.getDay()]}<b>{d.getDate()}</b>
          </div>
        ))}
      </div>

      <div className="tgrid-body" style={{ gridTemplateColumns: cols, minWidth: days.length > 1 ? 56 + days.length * 110 : 0 }}>
        <div className="tgrid-times">
          {hours.map((m) => <div key={m}>{hhmm(m)}</div>)}
        </div>

        {days.map((day) => {
          const key = toKey(day);
          const dayStart = startOfDay(day).getTime();
          const dayEvents = events
            .filter((a) => sameDay(new Date(a.startsAt), day))
            .map((a) => {
              const s = new Date(a.startsAt);
              const e = new Date(a.endsAt);
              return { a, id: a.id, startMin: minutesOfDay(s), endMin: Math.max(minutesOfDay(s) + 15, sameDay(e, s) ? minutesOfDay(e) : 1440) };
            });
          const layout = layoutOverlaps(dayEvents);
          const bands = workingHours ? offHoursBands(workingHours[day.getDay()], gridStart, gridEnd) : [];
          const blocks = (blocked || [])
            .map((b) => ({
              from: Math.max(0, (new Date(b.startsAt).getTime() - dayStart) / 60000),
              to: Math.min(1440, (new Date(b.endsAt).getTime() - dayStart) / 60000),
              reason: b.reason,
            }))
            .filter((b) => b.to > Math.max(b.from, 0) && b.from < 1440 && b.to > gridStart && b.from < gridEnd);
          const free = canCreate ? freeSlots?.get(key) || [] : [];

          return (
            <div key={key} className="tgrid-col" style={{ height }} onClick={(e) => clickColumn(e, day)}>
              {hours.map((m) => <div key={m} className={`hour ${canCreate ? 'click' : ''}`} />)}

              {bands.map((b, i) => (
                <div key={`o${i}`} className="off-hours" style={{ top: (b.from - gridStart) * PX_PER_MIN, height: (b.to - b.from) * PX_PER_MIN }}>
                  {b.label && <small>{b.label}</small>}
                </div>
              ))}
              {blocks.map((b, i) => {
                const from = Math.max(b.from, gridStart);
                const to = Math.min(b.to, gridEnd);
                return (
                  <div key={`b${i}`} className="off-hours blocked" style={{ top: (from - gridStart) * PX_PER_MIN, height: (to - from) * PX_PER_MIN }}>
                    <small>{b.reason || 'Bloqueado'}</small>
                  </div>
                );
              })}

              {free.map((s) => {
                const start = minutesOfDay(new Date(s.startsAt));
                const end = start + Math.round((new Date(s.endsAt) - new Date(s.startsAt)) / 60000);
                if (start < gridStart || end > gridEnd) return null;
                return (
                  <button
                    key={s.startsAt}
                    className="free-slot"
                    style={{ top: (start - gridStart) * PX_PER_MIN, height: Math.max(22, (end - start) * PX_PER_MIN - 2) }}
                    onClick={(e) => { e.stopPropagation(); onSlotClick(day, start, s.startsAt); }}
                    aria-label={`Horário livre às ${s.time}`}
                  >
                    <Plus size={12} /> {s.time}
                  </button>
                );
              })}

              {dayEvents.map(({ a, id, startMin, endMin }) => {
                const { col, cols: n } = layout.get(id);
                const top = (startMin - gridStart) * PX_PER_MIN;
                if (endMin <= gridStart || startMin >= gridEnd) return null;
                return (
                  <button
                    key={id}
                    className={`event ev-${a.status}`}
                    style={{ top: Math.max(0, top), height: Math.max(22, (endMin - startMin) * PX_PER_MIN - 2), left: `calc(${(col * 100) / n}% + 2px)`, width: `calc(${100 / n}% - 4px)` }}
                    onClick={(e) => { e.stopPropagation(); onEventClick(a); }}
                    title={`${a.service.name} — ${a.client.name} (${timeLabel(a.startsAt)}–${timeLabel(a.endsAt)})`}
                  >
                    <b>{a.client.name}</b>
                    <span>{timeLabel(a.startsAt)} – {timeLabel(a.endsAt)}</span>
                    <span>{a.service.name}{showProfessional ? ` · ${a.professional.name}` : ''}</span>
                  </button>
                );
              })}

              {sameDay(day, now) && nowMin >= gridStart && nowMin <= gridEnd && (
                <div className="now-line" style={{ top: (nowMin - gridStart) * PX_PER_MIN }} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
