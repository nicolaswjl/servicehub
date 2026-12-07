import { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from './ui/Alert.jsx';
import Field from './ui/Field.jsx';
import Modal from './ui/Modal.jsx';
import Spinner from './ui/Spinner.jsx';
import StatusBadge from './ui/StatusBadge.jsx';
import { useToast } from './ui/Toast.jsx';
import SlotPicker from './SlotPicker.jsx';
import { dateTime, money, STATUS_LABELS } from '../utils/format.js';

export default function AppointmentModal({ id, onClose, onChanged }) {
  const { user } = useAuth();
  const toast = useToast();
  const { data: a, loading, error, reload } = useFetch(() => api.get(`/appointments/${id}`), [id]);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState(null); // 'cancel' | 'reschedule' | 'complete'
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState(null);
  const [newStart, setNewStart] = useState(null);

  const staff = user.role === 'ADMIN' || user.role === 'PROFESSIONAL';
  const canCancel = a && ['SCHEDULED', 'CONFIRMED'].includes(a.status);

  // Executa uma ação (POST/PUT), mostra o erro da API se houver e recarrega os dados.
  async function act(fn, successMessage) {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
      if (successMessage) toast.success(successMessage);
      setMode(null);
      await reload();
      onChanged();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
    }
  }

  const DONE = {
    confirm: 'Agendamento confirmado.', start: 'Atendimento iniciado.', complete: 'Atendimento concluído.',
    'no-show': 'Falta registrada.', cancel: 'Agendamento cancelado.', reschedule: 'Agendamento remarcado.',
  };
  const post = (path, body) => act(() => api.post(`/appointments/${id}/${path}`, body ?? {}), DONE[path]);

  return (
    <Modal title="Detalhes do agendamento" onClose={onClose} wide>
      <Alert error={error} />
      {loading && !a && <Spinner />}
      {a && (
        <>
          <dl className="details">
            <dt>Status</dt><dd><StatusBadge status={a.status} /></dd>
            <dt>Quando</dt><dd>{dateTime(a.startsAt)} – {dateTime(a.endsAt)}</dd>
            <dt>Serviço</dt><dd>{a.service.name} ({a.durationMinutes} min) — {money(a.price)}</dd>
            <dt>Cliente</dt><dd>{a.client.name}{a.client.phone ? ` — ${a.client.phone}` : ''}</dd>
            <dt>Profissional</dt><dd>{a.professional.name}</dd>
            {a.notes && (<><dt>Observações</dt><dd>{a.notes}</dd></>)}
            {a.cancelReason && (<><dt>Motivo do cancelamento</dt><dd>{a.cancelReason}</dd></>)}
            {a.startedAt && (<><dt>Iniciado</dt><dd>{dateTime(a.startedAt)}</dd></>)}
            {a.completedAt && (<><dt>Concluído</dt><dd>{dateTime(a.completedAt)}</dd></>)}
          </dl>

          {staff && (
            <div className="form">
              <Field label="Observações internas (o cliente não vê)">
                <textarea rows={3} maxLength={2000} value={notes ?? a.professionalNotes ?? ''} onChange={(e) => setNotes(e.target.value)} />
              </Field>
              <div>
                <button className="btn" disabled={busy || notes === null}
                  onClick={() => act(() => api.put(`/appointments/${id}/professional-notes`, { notes }), 'Observações salvas.')}>
                  Salvar observações
                </button>
              </div>
            </div>
          )}

          <Alert error={actionError} />

          {mode === null && (
            <div className="actions wrap">
              {staff && a.status === 'SCHEDULED' && <button className="btn btn-primary" disabled={busy} onClick={() => post('confirm')}>Confirmar</button>}
              {staff && a.status === 'CONFIRMED' && <button className="btn btn-primary" disabled={busy} onClick={() => post('start')}>Iniciar atendimento</button>}
              {staff && a.status === 'IN_PROGRESS' && <button className="btn btn-primary" disabled={busy} onClick={() => setMode('complete')}>Concluir</button>}
              {staff && a.status === 'CONFIRMED' && <button className="btn" disabled={busy} onClick={() => post('no-show')}>Marcar falta</button>}
              {user.role !== 'PROFESSIONAL' && canCancel && <button className="btn" onClick={() => setMode('reschedule')}>Remarcar</button>}
              {canCancel && <button className="btn btn-danger" onClick={() => setMode('cancel')}>Cancelar agendamento</button>}
            </div>
          )}

          {mode === 'cancel' && (
            <div className="form">
              <Field label="Motivo (opcional)"><input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} /></Field>
              <div className="actions">
                <button className="btn" onClick={() => setMode(null)}>Voltar</button>
                <button className="btn btn-danger" disabled={busy} onClick={() => post('cancel', reason.trim() ? { reason: reason.trim() } : {})}>Confirmar cancelamento</button>
              </div>
            </div>
          )}

          {mode === 'complete' && (
            <div className="form">
              <Field label="Observações do atendimento (opcional)"><textarea rows={3} maxLength={2000} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
              <div className="actions">
                <button className="btn" onClick={() => setMode(null)}>Voltar</button>
                <button className="btn btn-primary" disabled={busy} onClick={() => post('complete', reason.trim() ? { notes: reason.trim() } : {})}>Concluir atendimento</button>
              </div>
            </div>
          )}

          {mode === 'reschedule' && (
            <div className="form">
              <SlotPicker serviceId={a.serviceId} professionalId={a.professionalId} selected={newStart} onPick={setNewStart} />
              <div className="actions">
                <button className="btn" onClick={() => setMode(null)}>Voltar</button>
                <button className="btn btn-primary" disabled={busy || !newStart} onClick={() => post('reschedule', { startsAt: newStart })}>Confirmar novo horário</button>
              </div>
            </div>
          )}

          {a.history?.length > 0 && (
            <>
              <h4>Histórico</h4>
              <ul className="timeline">
                {a.history.map((h) => (
                  <li key={h.id}>
                    <strong>{dateTime(h.createdAt)}</strong> — {h.toStatus ? STATUS_LABELS[h.toStatus] : h.action}
                    {h.actor && <> por {h.actor.name}</>}
                    {h.note && <em> ({h.note})</em>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </Modal>
  );
}
