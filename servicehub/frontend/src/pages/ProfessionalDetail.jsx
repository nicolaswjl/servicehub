import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from '../components/ui/Alert.jsx';
import Field from '../components/ui/Field.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import { BlockedTimes, WorkingHours } from '../components/Schedule.jsx';

export default function ProfessionalDetail() {
  const { id } = useParams();
  const { data, loading, error, reload } = useFetch(() => api.get(`/professionals/${id}`), [id]);
  const p = data?.professional;

  return (
    <>
      <PageHeader title={p ? p.name : 'Profissional'} subtitle={p?.email}>
        <Link className="btn" to="/profissionais">← Voltar</Link>
      </PageHeader>
      <Alert error={error} />
      {loading && !p && <Spinner />}
      {p && (
        <>
          <DataCard p={p} onSaved={reload} />
          <ServicesCard professionalId={p.id} />
          <WorkingHours professionalId={p.id} canEdit />
          <BlockedTimes professionalId={p.id} canEdit />
          <PasswordCard userId={p.userId} />
        </>
      )}
    </>
  );
}

function DataCard({ p, onSaved }) {
  const [form, setForm] = useState({ name: p.name, specialty: p.specialty || '', active: p.active });
  const [error, setError] = useState(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(null); setOk(false);
    try {
      await api.patch(`/professionals/${p.id}`, { name: form.name.trim(), specialty: form.specialty.trim() || null, active: form.active });
      setOk(true);
      onSaved();
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h3>Dados</h3>
      <Alert error={error} />
      <Alert type="success">{ok ? 'Dados salvos.' : ''}</Alert>
      <Field label="Nome"><input value={form.name} required minLength={2} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} /></Field>
      <Field label="Especialidade"><input value={form.specialty} onChange={(e) => setForm((f) => ({ ...f, specialty: e.target.value }))} /></Field>
      <label className="check"><input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} /> Profissional ativo (pode receber agendamentos e fazer login)</label>
      <div className="actions"><button className="btn btn-primary" disabled={busy}>Salvar</button></div>
    </form>
  );
}

// Define quais serviços o profissional executa (a API substitui o conjunto inteiro).
function ServicesCard({ professionalId }) {
  const all = useFetch(() => api.get('/services', { params: { pageSize: 100, active: 'true' } }), []);
  const mine = useFetch(() => api.get(`/professionals/${professionalId}/services`), [professionalId]);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (mine.data) setSelected(new Set(mine.data.data.map((s) => s.id))); }, [mine.data]);

  const toggle = (sid) => { setOk(false); setSelected((s) => { const n = new Set(s); n.has(sid) ? n.delete(sid) : n.add(sid); return n; }); };

  async function save() {
    setBusy(true); setError(null); setOk(false);
    try {
      await api.put(`/professionals/${professionalId}/services`, { serviceIds: [...selected] });
      setOk(true);
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  return (
    <div className="card">
      <h3>Serviços que executa</h3>
      <Alert error={all.error || mine.error || error} />
      {(all.loading || !selected) && <Spinner />}
      {selected && all.data && (
        all.data.data.length === 0 ? <p className="muted">Cadastre serviços primeiro na tela de Serviços.</p> : (
          <div className="checks">
            {all.data.data.map((s) => (
              <label key={s.id} className="check"><input type="checkbox" checked={selected.has(s.id)} onChange={() => toggle(s.id)} /> {s.name}</label>
            ))}
          </div>
        )
      )}
      <Alert type="success">{ok ? 'Serviços salvos.' : ''}</Alert>
      <div className="actions"><button className="btn btn-primary" onClick={save} disabled={busy || !selected}>Salvar serviços</button></div>
    </div>
  );
}

function PasswordCard({ userId }) {
  const [pwd, setPwd] = useState('');
  const [error, setError] = useState(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    if (!window.confirm('Definir uma nova senha para este profissional? As sessões dele serão encerradas.')) return;
    setBusy(true); setError(null); setOk(false);
    try {
      await api.post(`/users/${userId}/reset-password`, { newPassword: pwd });
      setPwd(''); setOk(true);
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h3>Redefinir senha</h3>
      <Alert error={error} />
      <Alert type="success">{ok ? 'Senha redefinida.' : ''}</Alert>
      <Field label="Nova senha" hint="Mínimo de 8 caracteres, com letras e números."><input type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} required minLength={8} maxLength={72} autoComplete="new-password" /></Field>
      <div className="actions"><button className="btn" disabled={busy}>Redefinir</button></div>
    </form>
  );
}
