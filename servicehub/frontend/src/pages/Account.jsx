import { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from '../components/ui/Alert.jsx';
import Field from '../components/ui/Field.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import { ROLE_LABELS } from '../utils/format.js';

export default function Account() {
  const { user } = useAuth();
  return (
    <>
      <PageHeader title="Minha conta" />
      <div className="card">
        <dl className="details"><dt>Nome</dt><dd>{user.name}</dd><dt>E-mail</dt><dd>{user.email}</dd><dt>Perfil</dt><dd>{ROLE_LABELS[user.role]}</dd></dl>
      </div>
      {user.role === 'CLIENT' && <MyClientData />}
      <ChangePassword />
      {user.role === 'ADMIN' && <CompanySettings />}
    </>
  );
}

function ChangePassword() {
  const { changePassword } = useAuth();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '' });
  const [error, setError] = useState(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setError(null); setOk(false);
    try {
      await changePassword(form);
      setForm({ currentPassword: '', newPassword: '' });
      setOk(true);
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h3>Trocar senha</h3>
      <Alert error={error} />
      <Alert type="success">{ok ? 'Senha alterada. Suas outras sessões foram encerradas.' : ''}</Alert>
      <Field label="Senha atual"><input type="password" value={form.currentPassword} onChange={(e) => setForm((f) => ({ ...f, currentPassword: e.target.value }))} required autoComplete="current-password" /></Field>
      <Field label="Nova senha" hint="Mínimo de 8 caracteres, com letras e números."><input type="password" value={form.newPassword} onChange={(e) => setForm((f) => ({ ...f, newPassword: e.target.value }))} required minLength={8} maxLength={72} autoComplete="new-password" /></Field>
      <div className="actions"><button className="btn btn-primary" disabled={busy}>Alterar senha</button></div>
    </form>
  );
}

// O cliente edita o próprio nome e telefone (e-mail só o administrador altera).
function MyClientData() {
  const { setUser } = useAuth();
  const { data, loading, error } = useFetch(() => api.get('/clients/me'), []);
  const [form, setForm] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [ok, setOk] = useState(false);
  const c = data?.client;
  const values = form ?? (c ? { name: c.name, phone: c.phone || '' } : null);

  async function submit(e) {
    e.preventDefault();
    setSaveError(null); setOk(false);
    try {
      const res = await api.patch('/clients/me', { name: values.name.trim(), phone: values.phone.trim() || null });
      setUser((u) => ({ ...u, name: res.data.client.name }));
      setOk(true);
    } catch (err) { setSaveError(err); }
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h3>Meus dados de cliente</h3>
      <Alert error={error || saveError} />
      <Alert type="success">{ok ? 'Dados salvos.' : ''}</Alert>
      {loading && !c && <Spinner />}
      {values && (
        <>
          <Field label="Nome"><input value={values.name} required minLength={2} onChange={(e) => { setOk(false); setForm({ ...values, name: e.target.value }); }} /></Field>
          <Field label="Telefone"><input value={values.phone} onChange={(e) => { setOk(false); setForm({ ...values, phone: e.target.value }); }} /></Field>
          <div className="actions"><button className="btn btn-primary">Salvar</button></div>
        </>
      )}
    </form>
  );
}

function CompanySettings() {
  const { data, loading, error } = useFetch(() => api.get('/company'), []);
  const [form, setForm] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [ok, setOk] = useState(false);
  const c = data?.company;
  const values = form ?? (c ? { name: c.name, timezone: c.timezone, cancellationHoursBefore: c.cancellationHoursBefore } : null);

  async function submit(e) {
    e.preventDefault();
    setSaveError(null); setOk(false);
    try {
      await api.patch('/company', { name: values.name.trim(), timezone: values.timezone.trim(), cancellationHoursBefore: Number(values.cancellationHoursBefore) });
      setOk(true);
    } catch (err) { setSaveError(err); }
  }
  const set = (k) => (e) => { setOk(false); setForm({ ...values, [k]: e.target.value }); };

  return (
    <form className="card form" onSubmit={submit}>
      <h3>Configurações da empresa</h3>
      <Alert error={error || saveError} />
      <Alert type="success">{ok ? 'Configurações salvas.' : ''}</Alert>
      {loading && !c && <Spinner />}
      {values && (
        <>
          <p className="muted">Identificador da empresa (usado no login e no cadastro de clientes): <code>{c.slug}</code></p>
          <Field label="Nome da empresa"><input value={values.name} onChange={set('name')} required minLength={2} /></Field>
          <Field label="Fuso horário" hint="Ex.: America/Sao_Paulo. Define o dia dos horários, relatórios e painel."><input value={values.timezone} onChange={set('timezone')} required /></Field>
          <Field label="Antecedência mínima para o cliente cancelar (horas)"><input type="number" min={0} max={720} value={values.cancellationHoursBefore} onChange={set('cancellationHoursBefore')} required /></Field>
          <div className="actions"><button className="btn btn-primary">Salvar</button></div>
        </>
      )}
    </form>
  );
}
