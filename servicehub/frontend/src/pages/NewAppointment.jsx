import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from '../components/ui/Alert.jsx';
import Field from '../components/ui/Field.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import SlotPicker from '../components/SlotPicker.jsx';
import { dateTime, money } from '../utils/format.js';

export default function NewAppointment() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isAdmin = user.role === 'ADMIN';

  const [clientSearch, setClientSearch] = useState('');
  const [clientId, setClientId] = useState(searchParams.get('clientId') || '');
  const [professionalId, setProfessionalId] = useState('');
  const [serviceId, setServiceId] = useState('');
  const [startsAt, setStartsAt] = useState(null);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const clients = useFetch(
    () => (isAdmin ? api.get('/clients', { params: { pageSize: 100, active: 'true', search: clientSearch || undefined } }) : Promise.resolve(null)),
    [isAdmin, clientSearch]
  );
  // Cliente vindo de "Novo agendamento" na ficha dele: garante que ele esteja entre as opções, mesmo fora da primeira página da busca.
  const preselected = useFetch(() => (isAdmin && searchParams.get('clientId') ? api.get(`/clients/${searchParams.get('clientId')}`) : Promise.resolve(null)), [isAdmin]);
  const professionals = useFetch(() => api.get('/professionals', { params: { pageSize: 100, active: isAdmin ? 'true' : undefined } }), []);
  const services = useFetch(
    () => (professionalId ? api.get(`/professionals/${professionalId}/services`) : Promise.resolve({ data: [] })),
    [professionalId]
  );
  const selectedService = (services.data?.data || []).find((s) => s.id === serviceId);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/appointments', {
        serviceId,
        professionalId,
        startsAt,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        ...(isAdmin ? { clientId } : {}),
      });
      navigate('/agendamentos', { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const ready = serviceId && professionalId && startsAt && (!isAdmin || clientId);

  return (
    <>
      <PageHeader title="Novo agendamento" subtitle="Escolha o profissional, o serviço e um horário livre" />
      <form className="card form" onSubmit={submit}>
        <Alert error={error} />
        <Alert error={professionals.error || services.error || clients.error} />

        {isAdmin && (
          <>
            <Field label="Buscar cliente"><input value={clientSearch} onChange={(e) => setClientSearch(e.target.value)} placeholder="Nome, e-mail ou telefone" /></Field>
            <Field label="Cliente">
              <select value={clientId} onChange={(e) => setClientId(e.target.value)} required>
                <option value="">Selecione...</option>
                {preselected.data?.client && !(clients.data?.data || []).some((c) => c.id === preselected.data.client.id) && (
                  <option value={preselected.data.client.id}>{preselected.data.client.name}</option>
                )}
                {(clients.data?.data || []).map((c) => <option key={c.id} value={c.id}>{c.name}{c.phone ? ` — ${c.phone}` : ''}</option>)}
              </select>
            </Field>
          </>
        )}

        <Field label="Profissional">
          <select value={professionalId} onChange={(e) => { setProfessionalId(e.target.value); setServiceId(''); setStartsAt(null); }} required>
            <option value="">Selecione...</option>
            {(professionals.data?.data || []).map((p) => <option key={p.id} value={p.id}>{p.name}{p.specialty ? ` — ${p.specialty}` : ''}</option>)}
          </select>
        </Field>

        <Field label="Serviço" hint={professionalId && (services.data?.data || []).length === 0 && !services.loading ? 'Este profissional ainda não tem serviços vinculados.' : undefined}>
          <select value={serviceId} onChange={(e) => { setServiceId(e.target.value); setStartsAt(null); }} required disabled={!professionalId}>
            <option value="">Selecione...</option>
            {(services.data?.data || []).map((s) => <option key={s.id} value={s.id}>{s.name} — {money(s.price)} ({s.durationMinutes} min)</option>)}
          </select>
        </Field>

        {serviceId && professionalId && (
          <SlotPicker serviceId={serviceId} professionalId={professionalId} selected={startsAt} onPick={setStartsAt} />
        )}

        <Field label="Observações (opcional)"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} rows={3} /></Field>

        {startsAt && selectedService && (
          <p className="summary">Resumo: <strong>{selectedService.name}</strong> em <strong>{dateTime(startsAt)}</strong> por <strong>{money(selectedService.price)}</strong></p>
        )}
        <div className="actions">
          <button type="button" className="btn" onClick={() => navigate('/agendamentos')}>Cancelar</button>
          <button className="btn btn-primary" disabled={!ready || busy}>{busy ? 'Agendando...' : 'Confirmar agendamento'}</button>
        </div>
      </form>
    </>
  );
}
