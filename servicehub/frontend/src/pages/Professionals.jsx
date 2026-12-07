import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, CheckCircle2, Eye, Mail, Pencil, Plus, Power, UserRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from '../components/ui/Alert.jsx';
import Avatar from '../components/ui/Avatar.jsx';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Field from '../components/ui/Field.jsx';
import Modal from '../components/ui/Modal.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import SearchInput from '../components/ui/SearchInput.jsx';
import { Skeleton } from '../components/ui/Skeleton.jsx';
import { useToast } from '../components/ui/Toast.jsx';
import PeriodFilter from '../components/PeriodFilter.jsx';
import { apiRange, presetRange } from '../utils/period.js';
import { cleanParams, money } from '../utils/format.js';

const PAGE_SIZE = 12;
const EMPTY_METRICS = { total: 0, completed: 0, noShow: 0, cancelled: 0, attendanceRate: null, completedValue: '0.00', today: { total: 0, completed: 0 } };

export default function Professionals() {
  const { user } = useAuth();
  const toast = useToast();
  const isAdmin = user.role === 'ADMIN';
  const [filters, setFilters] = useState({ search: '', active: '', specialty: '' });
  const [page, setPage] = useState(1);
  const [period, setPeriod] = useState({ preset: '30d', ...presetRange('30d') });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState(null);

  const params = cleanParams({ page, pageSize: PAGE_SIZE, ...filters, search: filters.search.trim(), active: isAdmin ? filters.active : '' });
  const list = useFetch(() => api.get('/professionals', { params }), [JSON.stringify(params)]);
  const specialties = useFetch(() => api.get('/professionals/specialties'), []);
  // Números do período (agendamentos, comparecimento, valor concluído, hoje): só o administrador recebe.
  const summary = useFetch(() => (isAdmin ? api.get('/professionals/summary', { params: apiRange(period) }) : Promise.resolve(null)), [isAdmin, period.from, period.to]);
  const metricsById = useMemo(() => new Map((summary.data?.data || []).map((m) => [m.professionalId, m])), [summary.data]);

  const setFilter = (key) => (value) => { setFilters((f) => ({ ...f, [key]: value })); setPage(1); };
  const onSearch = useMemo(() => setFilter('search'), []); // eslint-disable-line react-hooks/exhaustive-deps
  const hasFilters = Boolean(filters.search || filters.active || filters.specialty);

  async function toggleActive(p) {
    const next = !p.active;
    if (!next && !window.confirm(`Desativar ${p.name}? Ele deixa de receber agendamentos e de fazer login. O histórico é mantido.`)) return;
    try {
      await api.patch(`/professionals/${p.id}`, { active: next });
      toast.success(next ? 'Profissional reativado.' : 'Profissional desativado.');
      list.reload();
    } catch (err) {
      toast.error(err);
    }
  }

  return (
    <>
      <PageHeader title="Profissionais" subtitle={isAdmin ? 'Gerencie sua equipe e acompanhe o desempenho' : 'Conheça a equipe e agende seu horário'}>
        {isAdmin && <Button variant="primary" icon={Plus} onClick={() => setCreating(true)}>Novo profissional</Button>}
        {!isAdmin && <Link className="btn btn-primary" to="/agendamentos/novo"><Plus size={16} /> Agendar</Link>}
      </PageHeader>

      <div className="card">
        <div className="filters">
          <SearchInput value={filters.search} onChange={onSearch} placeholder={isAdmin ? 'Nome, e-mail ou especialidade' : 'Nome ou especialidade'} label="Buscar profissionais" />
          {(specialties.data?.data || []).length > 0 && (
            <Field label="Especialidade">
              <select value={filters.specialty} onChange={(e) => setFilter('specialty')(e.target.value)}>
                <option value="">Todas</option>
                {specialties.data.data.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
          )}
          {isAdmin && (
            <Field label="Situação">
              <select value={filters.active} onChange={(e) => setFilter('active')(e.target.value)}>
                <option value="">Todos</option><option value="true">Ativos</option><option value="false">Inativos</option>
              </select>
            </Field>
          )}
        </div>
        {isAdmin && (
          <div style={{ marginTop: '.9rem' }}>
            <span className="muted small">Período dos indicadores dos cards</span>
            <PeriodFilter value={period} onChange={setPeriod} />
          </div>
        )}
      </div>

      <Alert error={list.error || summary.error} />
      {list.loading && !list.data ? (
        <div className="cards">{[0, 1, 2, 3].map((i) => <div className="card" key={i}><Skeleton height={190} /></div>)}</div>
      ) : list.data && (list.data.data.length === 0 ? (
        <EmptyState card icon={UserRound} title={hasFilters ? 'Nenhum profissional encontrado' : 'Nenhum profissional cadastrado'}>
          {hasFilters ? 'Tente outro termo ou limpe os filtros.' : isAdmin ? 'Cadastre o primeiro profissional para liberar a agenda.' : 'A empresa ainda não cadastrou profissionais.'}
        </EmptyState>
      ) : (
        <>
          <div className="cards">
            {list.data.data.map((p) => (
              <ProfessionalCard key={p.id} p={p} isAdmin={isAdmin} loadingMetrics={summary.loading && !summary.data}
                metrics={metricsById.get(p.id) || EMPTY_METRICS}
                onEdit={() => setEditing(p)} onToggle={() => toggleActive(p)} />
            ))}
          </div>
          <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} />
        </>
      ))}

      {creating && <NewProfessional onClose={() => setCreating(false)} onSaved={() => { setCreating(false); list.reload(); specialties.reload(); summary.reload(); }} />}
      {editing && <EditProfessional p={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); specialties.reload(); }} />}
    </>
  );
}

function ProfessionalCard({ p, isAdmin, metrics, loadingMetrics, onEdit, onToggle }) {
  const rate = metrics.attendanceRate;
  const tone = rate == null ? '' : rate >= 85 ? 'good' : rate >= 60 ? 'warn' : 'bad';
  const today = metrics.today;
  const todayPct = today.total === 0 ? 0 : Math.round((today.completed / today.total) * 100);

  return (
    <article className={`card pro-card ${p.active === false ? 'off' : ''}`}>
      <div className="pro-top">
        <Avatar name={p.name} size="lg" />
        <div className="who">
          <h3>{p.name}</h3>
          <div className="meta">
            <span>{p.specialty || 'Sem especialidade'}</span>
            {isAdmin && <span><Mail size={13} /> {p.email}</span>}
          </div>
        </div>
        {isAdmin && <span className={`badge ${p.active ? 'badge-ok' : 'badge-off'}`}>{p.active ? 'Ativo' : 'Inativo'}</span>}
      </div>

      {isAdmin && (
        <>
          <div className="pro-metrics" aria-busy={loadingMetrics || undefined}>
            <div className="metric"><span><CalendarCheck size={12} /> Agendamentos</span><strong>{loadingMetrics ? '…' : metrics.total}</strong></div>
            <div className="metric"><span><CheckCircle2 size={12} /> Concluídos</span><strong>{loadingMetrics ? '…' : metrics.completed}</strong></div>
            <div className="metric"><span>Valor concluído</span><strong>{loadingMetrics ? '…' : money(metrics.completedValue)}</strong></div>
          </div>
          <div className="pro-progress">
            <div><span>Comparecimento</span><strong>{rate == null ? 'sem dados' : `${rate.toLocaleString('pt-BR')}%`}</strong></div>
            <div className={`progress ${tone}`} role="progressbar" aria-valuenow={rate ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label="Comparecimento"><i style={{ width: `${rate ?? 0}%` }} /></div>
            <div style={{ marginTop: 6 }}><span>Hoje</span><strong>{today.total === 0 ? 'sem agendamentos' : `${today.completed} de ${today.total} concluídos`}</strong></div>
            <div className="progress" role="progressbar" aria-valuenow={todayPct} aria-valuemin={0} aria-valuemax={100} aria-label="Progresso de hoje"><i style={{ width: `${todayPct}%` }} /></div>
          </div>
          <div className="pro-actions">
            <Link className="btn btn-sm grow" to={`/profissionais/${p.id}`}><Eye size={14} /> Ver</Link>
            <Button size="sm" icon={Pencil} onClick={onEdit} aria-label={`Editar ${p.name}`}>Editar</Button>
            <Button size="sm" variant={p.active ? 'danger' : 'default'} icon={Power} onClick={onToggle}>{p.active ? 'Desativar' : 'Reativar'}</Button>
          </div>
        </>
      )}
    </article>
  );
}

function NewProfessional({ onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: '', email: '', password: '', specialty: '' });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post('/professionals', cleanParams({ name: form.name.trim(), email: form.email.trim(), password: form.password, specialty: form.specialty.trim() }));
      toast.success('Profissional cadastrado. Defina serviços e expediente em "Ver".');
      onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Novo profissional" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <Alert error={error} />
        <Field label="Nome"><input value={form.name} onChange={set('name')} required minLength={2} autoFocus /></Field>
        <Field label="E-mail (será o login)"><input type="email" value={form.email} onChange={set('email')} required /></Field>
        <Field label="Senha inicial" hint="Mínimo de 8 caracteres, com letras e números."><input type="password" value={form.password} onChange={set('password')} required minLength={8} maxLength={72} autoComplete="new-password" /></Field>
        <Field label="Especialidade (opcional)"><input value={form.specialty} onChange={set('specialty')} /></Field>
        <div className="actions">
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" variant="primary" loading={busy}>Cadastrar</Button>
        </div>
      </form>
    </Modal>
  );
}

function EditProfessional({ p, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: p.name, specialty: p.specialty || '', active: p.active });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.patch(`/professionals/${p.id}`, { name: form.name.trim(), specialty: form.specialty.trim() || null, active: form.active });
      toast.success('Profissional atualizado.');
      onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title="Editar profissional" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <Alert error={error} />
        <Field label="Nome"><input value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} required minLength={2} autoFocus /></Field>
        <Field label="Especialidade"><input value={form.specialty} onChange={(e) => setForm((f) => ({ ...f, specialty: e.target.value }))} /></Field>
        <label className="check"><input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} /> Profissional ativo</label>
        <p className="muted small" style={{ margin: 0 }}>Serviços, expediente, bloqueios e senha ficam em <b>Ver</b>.</p>
        <div className="actions">
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" variant="primary" loading={busy}>Salvar</Button>
        </div>
      </form>
    </Modal>
  );
}
