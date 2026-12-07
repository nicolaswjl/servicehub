import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from '../components/ui/Alert.jsx';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Field from '../components/ui/Field.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import AppointmentModal from '../components/AppointmentModal.jsx';
import MiniCalendar from '../components/agenda/MiniCalendar.jsx';
import MonthView from '../components/agenda/MonthView.jsx';
import QuickBookModal from '../components/agenda/QuickBookModal.jsx';
import TimeGrid from '../components/agenda/TimeGrid.jsx';
import { addDays, addMonths, minutesOfDay, sameDay, startOfDay, startOfWeek, timeLabel, titleFor, toKey, visibleRange } from '../utils/calendar.js';
import { STATUS_LABELS } from '../utils/format.js';

const LEGEND = [['SCHEDULED', '#a9c1fa'], ['CONFIRMED', '#8fdbe8'], ['IN_PROGRESS', '#f2c46d'], ['COMPLETED', '#8fd6ac'], ['NO_SHOW', '#f2a1a1'], ['CANCELLED', '#d0d6e4']];

// Busca TODAS as páginas de agendamentos do período (a API entrega até 200 por página).
async function fetchAllAppointments(params) {
  const all = [];
  for (let page = 1; page <= 10; page += 1) {
    const { data } = await api.get('/appointments', { params: { ...params, page, pageSize: 200, order: 'asc' } });
    all.push(...data.data);
    if (all.length >= data.total) break;
  }
  return all;
}

export default function Agenda() {
  const { user } = useAuth();
  const isProfessional = user.role === 'PROFESSIONAL';
  const canSeeSchedule = user.role === 'ADMIN' || isProfessional; // o expediente só pode ser lido por administrador e pelo próprio profissional

  const [view, setView] = useState('week');
  const [anchor, setAnchor] = useState(() => startOfDay(new Date()));
  const [professionalFilter, setProfessionalFilter] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [showCancelled, setShowCancelled] = useState(false);
  const [openId, setOpenId] = useState(null);
  const [booking, setBooking] = useState(null); // { start: Date, serviceId? }

  const me = useFetch(() => (isProfessional ? api.get('/professionals/me') : Promise.resolve(null)), [isProfessional]);
  const professionals = useFetch(() => (isProfessional ? Promise.resolve(null) : api.get('/professionals', { params: { pageSize: 100, active: user.role === 'ADMIN' ? 'true' : undefined } })), [isProfessional]);
  const professionalList = professionals.data?.data || [];
  const professionalId = isProfessional ? me.data?.professional?.id || '' : professionalFilter;
  const professional = isProfessional ? me.data?.professional : professionalList.find((p) => p.id === professionalFilter);

  const services = useFetch(
    () => (professionalId ? api.get(`/professionals/${professionalId}/services`) : api.get('/services', { params: { pageSize: 100, active: user.role === 'ADMIN' ? 'true' : undefined } })),
    [professionalId]
  );
  const serviceList = services.data?.data || [];

  const range = visibleRange(view, anchor);
  const rangeKey = `${toKey(range.from)}_${toKey(range.to)}`;

  const appointments = useFetch(
    () => fetchAllAppointments({
      from: range.from.toISOString(), to: range.to.toISOString(),
      ...(professionalId && !isProfessional ? { professionalId } : {}),
      ...(serviceId ? { serviceId } : {}),
    }),
    [rangeKey, professionalId, serviceId, isProfessional]
  );
  const events = useMemo(
    () => (appointments.data || []).filter((a) => showCancelled || a.status !== 'CANCELLED'),
    [appointments.data, showCancelled]
  );

  // Expediente e bloqueios do profissional escolhido (fundo da grade).
  const schedule = useFetch(async () => {
    if (!professionalId || !canSeeSchedule) return null;
    const [wh, bl] = await Promise.all([
      api.get(`/professionals/${professionalId}/working-hours`),
      api.get(`/professionals/${professionalId}/blocked-times`),
    ]);
    return { days: Object.fromEntries(wh.data.days.map((d) => [d.weekday, d])), blocked: bl.data.data };
  }, [professionalId, canSeeSchedule]);

  const canCreate = !isProfessional && Boolean(professionalId);
  const days = view === 'day' ? [anchor] : view === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(anchor), i)) : [];

  // Horários livres reais (API) quando há profissional E serviço escolhidos. Só de hoje em diante.
  const free = useFetch(async () => {
    if (!canCreate || !serviceId || view === 'month') return new Map();
    const today = startOfDay(new Date());
    const entries = await Promise.all(
      days.filter((d) => d >= today).map((d) =>
        api.get('/availability', { params: { serviceId, professionalId, date: toKey(d) } })
          .then((r) => [toKey(d), r.data.slots])
          .catch(() => [toKey(d), []])
      )
    );
    return new Map(entries);
  }, [canCreate, serviceId, professionalId, view, rangeKey]);

  // Altura da grade: das 08h às 19h, ampliada para caber expediente e agendamentos.
  let gridStart = 8 * 60;
  let gridEnd = 19 * 60;
  for (const wh of Object.values(schedule.data?.days || {})) {
    const [sh, sm] = wh.start.split(':').map(Number);
    const [eh, em] = wh.end.split(':').map(Number);
    gridStart = Math.min(gridStart, sh * 60 + sm);
    gridEnd = Math.max(gridEnd, eh * 60 + em);
  }
  for (const a of events) {
    gridStart = Math.min(gridStart, minutesOfDay(new Date(a.startsAt)));
    gridEnd = Math.max(gridEnd, sameDay(new Date(a.endsAt), new Date(a.startsAt)) ? minutesOfDay(new Date(a.endsAt)) : 1440);
  }
  gridStart = Math.max(0, Math.floor(gridStart / 60) * 60);
  gridEnd = Math.min(1440, Math.ceil(gridEnd / 60) * 60);

  const move = (dir) => setAnchor((a) => (view === 'month' ? addMonths(a, dir) : addDays(a, dir * (view === 'week' ? 7 : 1))));
  const dayEvents = events.filter((a) => sameDay(new Date(a.startsAt), anchor)).sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt));

  const onSlotClick = (day, minutes) => {
    const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, minutes);
    if (start < new Date()) return; // não agenda no passado (a API também recusa)
    setBooking({ start, serviceId });
  };

  return (
    <>
      <PageHeader title="Agenda" subtitle="Veja, filtre e agende pelos horários da equipe">
        {!isProfessional && <Link className="btn btn-primary" to="/agendamentos/novo"><Plus size={16} /> Novo agendamento</Link>}
      </PageHeader>

      <div className="agenda">
        <div className="agenda-side">
          <MiniCalendar selected={anchor} view={view} onSelect={setAnchor} />
          <div className="card">
            <h3>{sameDay(anchor, new Date()) ? 'Hoje' : anchor.toLocaleDateString('pt-BR', { day: 'numeric', month: 'long' })}</h3>
            {appointments.loading && !appointments.data ? <Spinner /> : dayEvents.length === 0 ? (
              <p className="muted" style={{ margin: 0 }}>Nenhum agendamento neste dia.</p>
            ) : (
              <div className="day-list">
                {dayEvents.map((a) => (
                  <button key={a.id} className="day-item" onClick={() => setOpenId(a.id)}>
                    <span className="time">{timeLabel(a.startsAt)}</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <strong style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.client.name}</strong>
                      <small>{a.service.name}</small>
                    </span>
                    <span className={`badge badge-${a.status}`}>{STATUS_LABELS[a.status]}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="card agenda-main">
          <div className="agenda-bar">
            <div className="agenda-nav">
              <Button size="sm" onClick={() => setAnchor(startOfDay(new Date()))}>Hoje</Button>
              <button className="btn btn-ghost btn-icon btn-sm" onClick={() => move(-1)} aria-label="Anterior"><ChevronLeft size={18} /></button>
              <button className="btn btn-ghost btn-icon btn-sm" onClick={() => move(1)} aria-label="Próximo"><ChevronRight size={18} /></button>
              <h2>{titleFor(view, anchor)}</h2>
            </div>
            <div className="segmented" role="group" aria-label="Visualização">
              {[['day', 'Dia'], ['week', 'Semana'], ['month', 'Mês']].map(([k, label]) => (
                <button key={k} className={view === k ? 'active' : ''} onClick={() => setView(k)}>{label}</button>
              ))}
            </div>
          </div>

          <div className="agenda-filters">
            {!isProfessional && (
              <Field label="Profissional">
                <select value={professionalFilter} onChange={(e) => { setProfessionalFilter(e.target.value); setServiceId(''); }}>
                  <option value="">Todos</option>
                  {professionalList.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </Field>
            )}
            <Field label="Serviço">
              <select value={serviceId} onChange={(e) => setServiceId(e.target.value)}>
                <option value="">Todos</option>
                {serviceList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <label className="check" style={{ paddingBottom: 8 }}>
              <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} /> Mostrar cancelados
            </label>
          </div>

          {(appointments.error || schedule.error) && <div style={{ padding: '.75rem 1.1rem 0' }}><Alert error={appointments.error || schedule.error} /></div>}
          {!isProfessional && !professionalId && view !== 'month' && user.role !== 'PROFESSIONAL' && (
            <div style={{ padding: '.75rem 1.1rem 0' }}><Alert type="info">Escolha um <b>profissional</b> para ver o expediente e os horários livres, e para agendar clicando na agenda.</Alert></div>
          )}
          {canCreate && !serviceId && view !== 'month' && (
            <div style={{ padding: '.75rem 1.1rem 0' }}><Alert type="info">Clique em um horário vazio para agendar. Escolha também um <b>serviço</b> para destacar os horários livres.</Alert></div>
          )}

          {appointments.loading && !appointments.data ? (
            <div style={{ padding: '2rem' }}><Spinner label="Carregando agenda..." /></div>
          ) : view === 'month' ? (
            <MonthView anchor={anchor} events={events} onDayClick={(d) => { setAnchor(d); setView('day'); }} onEventClick={(a) => setOpenId(a.id)} />
          ) : events.length === 0 && !professionalId ? (
            <EmptyState icon={CalendarDays} title="Nenhum agendamento neste período">Use as setas para navegar ou escolha um profissional para ver os horários livres.</EmptyState>
          ) : (
            <TimeGrid
              days={days} events={events}
              workingHours={schedule.data?.days || null} blocked={schedule.data?.blocked || []}
              freeSlots={free.data} gridStart={gridStart} gridEnd={gridEnd}
              canCreate={canCreate} showProfessional={!professionalId}
              onEventClick={(a) => setOpenId(a.id)}
              onSlotClick={(day, minutes, slotStartsAt) => (slotStartsAt ? setBooking({ start: new Date(slotStartsAt), serviceId }) : onSlotClick(day, minutes))}
            />
          )}

          <div className="legend">
            {LEGEND.filter(([k]) => showCancelled || k !== 'CANCELLED').map(([k, color]) => <span key={k}><i style={{ background: color }} />{STATUS_LABELS[k]}</span>)}
            {canCreate && view !== 'month' && <span><i style={{ background: 'transparent', border: '1px dashed #8fb0f5' }} />Horário livre</span>}
            {canSeeSchedule && professionalId && view !== 'month' && <span><i style={{ background: '#e3e8f2' }} />Fora do expediente / bloqueado</span>}
            <span className="muted" style={{ marginLeft: 'auto' }}>Horários no fuso do seu navegador</span>
          </div>
        </div>
      </div>

      {openId && <AppointmentModal id={openId} onClose={() => setOpenId(null)} onChanged={appointments.reload} />}
      {booking && professional && (
        <QuickBookModal
          professional={professional} start={booking.start} serviceId={booking.serviceId}
          onClose={() => setBooking(null)}
          onCreated={() => { setBooking(null); appointments.reload(); free.reload(); }}
        />
      )}
    </>
  );
}
