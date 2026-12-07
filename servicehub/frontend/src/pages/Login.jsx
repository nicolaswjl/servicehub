import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { Sparkles } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import Alert from '../components/ui/Alert.jsx';
import Field from '../components/ui/Field.jsx';

export default function Login() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({
    companySlug: localStorage.getItem('servicehub.companySlug') || '',
    email: '',
    password: '',
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={location.state?.from || '/'} replace />;

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login({ ...form, companySlug: form.companySlug.trim().toLowerCase(), email: form.email.trim() });
      localStorage.setItem('servicehub.companySlug', form.companySlug.trim().toLowerCase());
      navigate(location.state?.from || '/', { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={submit}>
        <h1><span className="brand-mark"><Sparkles size={18} /></span>ServiceHub</h1>
        <p className="muted">Entre na sua conta</p>
        <Alert error={error} />
        <Field label="Identificador da empresa" hint="O mesmo usado no cadastro da empresa (ex.: minha-empresa)">
          <input value={form.companySlug} onChange={set('companySlug')} required autoComplete="organization" />
        </Field>
        <Field label="E-mail">
          <input type="email" value={form.email} onChange={set('email')} required autoComplete="username" />
        </Field>
        <Field label="Senha">
          <input type="password" value={form.password} onChange={set('password')} required autoComplete="current-password" />
        </Field>
        <Button type="submit" variant="primary" loading={busy}>Entrar</Button>
        <p className="muted center">
          Ainda não tem conta? <Link to="/cadastro">Cadastre-se</Link>
        </p>
      </form>
    </div>
  );
}
