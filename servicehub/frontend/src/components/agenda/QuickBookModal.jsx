import { useEffect, useState } from 'react';
import { api } from '../../services/api.js';
import useFetch from '../../hooks/useFetch.js';
import { useAuth } from '../../context/AuthContext.jsx';
import Alert from '../ui/Alert.jsx';
import Button from '../ui/Button.jsx';
import Field from '../ui/Field.jsx';
import Modal from '../ui/Modal.jsx';
import SearchInput from '../ui/SearchInput.jsx';
import { useToast } from '../ui/Toast.jsx';
import { toKey } from '../../utils/calendar.js';
import { dateTime, money } from '../../utils/format.js';

// Agendamento rápido, aberto ao clicar num horário da agenda.
// O horário é conferido na API (/availability): expediente, bloqueios, conflitos e duração do serviço.
// Se o horário clicado não servir para o serviço escolhido, mostramos os horários livres do dia para escolher outro.
export default function QuickBookModal({ professional, start, serviceId: initialServiceId, onClose, onCreated }) {
  const { user } = useAuth();
  const toast = useToast();
  const isAdmin = user.role === 'ADMIN';
  const [serviceId, setServiceId] = useState(initialServiceId || '');
  const [startsAt, setStartsAt] = useState(start.toISOString());
  const [clientSearch, setClientSearch] = useState('');
  const [clientId, setClientId] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const services = useFetch(() => api.get(`/professionals/${professional.id}/services`), [professional.id]);
  const clients = useFetch(
    () => (isAdmin ? api.get('/clients', { params: { pageSize: 50, active: 'true', search: clientSearch || undefined } }) : Promise.resolve(null)),
    [isAdmin, clientSearch]
  );
  const availability = useFetch(
    () => (serviceId ? api.get('/availability', { params: { serviceId, professionalId: professional.id, date: toKey(start) } }) : Promise.resolve(null)),
    [serviceId, professional.id, toKey(start)]
  );

  const service = (services.data?.data || []).find((s) => s.id === serviceId);
  const slots = availability.data?.slots || [];
  const wanted = new Date(start).getTime();
  const clickedIsFree = slots.some((s) => new Date(s.startsAt).getTime() === wanted);

  // Ao escolher o serviço, volta para o horário clicado se ele estiver livre.
  useEffect(() => {
    if (!availability.data) return;
    if (clickedIsFree) setStartsAt(new Date(start).toISOString());
    else if (!slots.some((s) => s.startsAt === startsAt)) setStartsAt(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availability.data]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/appointments', {
        serviceId, professionalId: professional.id, startsAt,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(isAdmin ? { clientId } : {}),
      });
      toast.success('Agendamento criado.');
      onCreated();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const ready = serviceId && startsAt && (!isAdmin || clientId);

  return (
    <Modal title="Novo agendamento" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <Alert error={error} />
        <Alert error={services.error || clients.error || availability.error} />
        <p className="summary">{professional.name} · {dateTime(start.toISOString())}</p>

        {isAdmin && (
          <>
            <Field label="Buscar cliente"><SearchInput value={clientSearch} onChange={setClientSearch} placeholder="Nome, e-mail ou telefone" /></Field>
            <Field label="Cliente">
              <select value={clientId} onChange={(e) => setClientId(e.target.value)} required>
                <option value="">Selecione...</option>
                {(clients.data?.data || []).map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` — ${c.phone}` : ''}</option>)}
              </select>
            </Field>
          </>
        )}

        <Field label="Serviço" hint={!services.loading && (services.data?.data || []).length === 0 ? 'Este profissional ainda não tem serviços vinculados.' : undefined}>
          <select value={serviceId} onChange={(e) => setServiceId(e.target.value)} required>
            <option value="">Selecione...</option>
            {(services.data?.data || []).map((s) => <option key={s.id} value={s.id}>{s.name} — {money(s.price)} ({s.durationMinutes} min)</option>)}
          </select>
        </Field>

        {serviceId && availability.data && (
          clickedIsFree ? (
            <Alert type="success">Horário disponível para {service?.name}.</Alert>
          ) : (
            <>
              <Alert type="error">
                {slots.length === 0
                  ? 'Não há horários livres neste dia para este serviço.'
                  : 'Esse horário não está livre para este serviço (fora do expediente, bloqueado ou em conflito). Escolha um dos horários livres:'}
              </Alert>
              <div className="slots">
                {slots.map((s) => (
                  <button type="button" key={s.startsAt} className={`slot ${startsAt === s.startsAt ? 'slot-active' : ''}`} onClick={() => setStartsAt(s.startsAt)}>{s.time}</button>
                ))}
              </div>
            </>
          )
        )}

        <Field label="Observações (opcional)"><textarea rows={2} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <div className="actions">
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" variant="primary" loading={busy} disabled={!ready}>Confirmar agendamento</Button>
        </div>
      </form>
    </Modal>
  );
}
