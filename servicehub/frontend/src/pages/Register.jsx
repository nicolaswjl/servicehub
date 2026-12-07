import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../services/api.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Sparkles } from 'lucide-react';
import Button from '../components/ui/Button.jsx';
import Alert from '../components/ui/Alert.jsx';
import Field from '../components/ui/Field.jsx';

// Duas opções: criar uma empresa nova (você vira administrador) ou entrar como cliente de uma empresa existente.
export default function Register() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [mode, setMode] = useState('client');
  const [form, setForm] = useState({ companyName: '', companySlug: '', name: '', email: '', password: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const slug = form.companySlug.trim().toLowerCase();
    try {
      if (mode === 'company') {
        await api.post('/auth/register-company', {
          companyName: form.companyName.trim(), slug, name: form.name.trim(), email: form.email.trim(), password: form.password,
        });
      } else {
        await api.post('/auth/register', {
          companySlug: slug, name: form.name.trim(), email: form.email.trim(), password: form.password,
        });
      }
      // Já entra automaticamente depois de cadastrar.
      await login({ companySlug: slug, email: form.email.trim(), password: form.password });
      localStorage.setItem('servicehub.companySlug', slug);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <form className="card auth-card" onSubmit={submit}>
        <h1><span className="brand-mark"><Sparkles size={18} /></span>Criar conta</h1>
        <div className="tabs">
          <button type="button" className={mode === 'client' ? 'tab active' : 'tab'} onClick={() => setMode('client')}>Sou cliente</button>
          <button type="button" className={mode === 'company' ? 'tab active' : 'tab'} onClick={() => setMode('company')}>Cadastrar empresa</button>
        </div>
        <Alert error={error} />
        {mode === 'company' && (
          <Field label="Nome da empresa">
            <input value={form.companyName} onChange={set('companyName')} required minLength={2} />
          </Field>
        )}
        <Field
          label="Identificador da empresa"
          hint={mode === 'company' ? 'Letras minúsculas, números e hífen. Será usado no login.' : 'Pergunte à empresa qual é o identificador dela.'}
        >
          <input value={form.companySlug} onChange={set('companySlug')} required minLength={3} pattern="[A-Za-z0-9]+(-[A-Za-z0-9]+)*" />
        </Field>
        <Field label="Seu nome"><input value={form.name} onChange={set('name')} required minLength={2} /></Field>
        <Field label="E-mail"><input type="email" value={form.email} onChange={set('email')} required /></Field>
        <Field label="Senha" hint="Mínimo de 8 caracteres, com letras e números.">
          <input type="password" value={form.password} onChange={set('password')} required minLength={8} maxLength={72} autoComplete="new-password" />
        </Field>
        <Button type="submit" variant="primary" loading={busy}>Criar conta</Button>
        <p className="muted center">Já tem conta? <Link to="/login">Entrar</Link></p>
      </form>
    </div>
  );
}
