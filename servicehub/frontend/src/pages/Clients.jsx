import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, CalendarX2, Eye, Pencil, Plus, Power, UserCheck, UserPlus, Users } from 'lucide-react';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from '../components/ui/Alert.jsx';
import Avatar from '../components/ui/Avatar.jsx';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Field from '../components/ui/Field.jsx';
import KpiCard from '../components/ui/KpiCard.jsx';
import Modal from '../components/ui/Modal.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import SearchInput from '../components/ui/SearchInput.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import { CardsSkeleton, TableSkeleton } from '../components/ui/Skeleton.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';
import { useToast } from '../components/ui/Toast.jsx';
import { cleanParams, dateOnly, dateTime, money, PAYMENT_STATUS_LABELS } from '../utils/format.js';

const PAGE_SIZE = 15;

export default function Clients() {
  const toast = useToast();
  const [filters, setFilters] = useState({ search: '', active: '', hasAppointments: '' });
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null); // null | 'new' | cliente
  const [viewing, setViewing] = useState(null);

  const summary = useFetch(() => api.get('/clients/summary'), []);
  const params = cleanParams({ page, pageSize: PAGE_SIZE, ...filters, search: filters.search.trim() });
  const list = useFetch(() => api.get('/clients', { params }), [JSON.stringify(params)]);

  const setFilter = (key) => (value) => { setFilters((f) => ({ ...f, [key]: value })); setPage(1); };
  const onSearch = useMemo(() => setFilter('search'), []); // eslint-disable-line react-hooks/exhaustive-deps
  const refresh = () => { list.reload(); summary.reload(); };

  async function toggleActive(c) {
    const next = !c.active;
    if (!next && !window.confirm(`Desativar ${c.name}? O histórico é mantido e você pode reativar depois.`)) return;
    try {
      await api.patch(`/clients/${c.id}`, { active: next });
      toast.success(next ? 'Cliente reativado.' : 'Cliente desativado.');
      refresh();
    } catch (err) {
      toast.error(err);
    }
  }

  const s = summary.data;
  const hasFilters = Boolean(filters.search || filters.active || filters.hasAppointments);

  return (
    <>
      <PageHeader title="Clientes" subtitle="Cadastro, histórico e relacionamento com seus clientes">
        <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Novo cliente</Button>
      </PageHeader>

      <Alert error={summary.error} />
      {summary.loading && !s ? <CardsSkeleton count={5} height={86} /> : s && (
        <div className="grid stats">
          <KpiCard icon={Users} tone="blue" label="Total de clientes" value={s.total} hint={`${s.inactive} inativo(s)`} />
          <KpiCard icon={UserCheck} tone="green" label="Clientes ativos" value={s.active} />
          <KpiCard icon={UserPlus} tone="violet" label="Novos (30 dias)" value={s.newClients} />
          <KpiCard icon={CalendarCheck} tone="cyan" label="Com agendamentos" value={s.withAppointments} hint={`${s.attendedInPeriod} nos últimos 30 dias`} />
          <KpiCard icon={CalendarX2} tone="amber" label="Nunca agendaram" value={s.withoutAppointments} />
        </div>
      )}

      <div className="card">
        <div className="card-head">
          <div><h3>Lista de clientes</h3><p className="muted small">{list.data ? `${list.data.total} cliente(s)${hasFilters ? ' com os filtros atuais' : ''}` : '\u00a0'}</p></div>
          <div className="filters">
            <SearchInput value={filters.search} onChange={onSearch} placeholder="Nome, e-mail ou telefone" label="Buscar clientes" />
            <Field label="Situação">
              <select value={filters.active} onChange={(e) => setFilter('active')(e.target.value)}>
                <option value="">Todos</option><option value="true">Ativos</option><option value="false">Inativos</option>
              </select>
            </Field>
            <Field label="Agendamentos">
              <select value={filters.hasAppointments} onChange={(e) => setFilter('hasAppointments')(e.target.value)}>
                <option value="">Todos</option><option value="true">Já agendaram</option><option value="false">Nunca agendaram</option>
              </select>
            </Field>
          </div>
        </div>

        <Alert error={list.error} />
        {list.loading && !list.data ? <TableSkeleton /> : list.data && (list.data.data.length === 0 ? (
          <EmptyState icon={Users} title={hasFilters ? 'Nenhum cliente encontrado' : 'Você ainda não tem clientes'}>
            {hasFilters ? 'Tente outro termo de busca ou limpe os filtros.' : 'Cadastre o primeiro cliente ou aguarde alguém se cadastrar pelo site.'}
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap">
              <table className="table-stack">
                <thead>
                  <tr><th>Cliente</th><th>Telefone</th><th className="num">Atendimentos</th><th>Último agendamento</th><th>Situação</th><th /></tr>
                </thead>
                <tbody>
                  {list.data.data.map((c) => (
                    <tr key={c.id}>
                      <td className="cell-main">
                        <div className="cell-person">
                          <Avatar name={c.name} />
                          <div><strong>{c.name}</strong><small>{c.email || 'Sem e-mail'}</small></div>
                        </div>
                      </td>
                      <td data-label="Telefone">{c.phone || '—'}</td>
                      <td data-label="Atendimentos" className="num">{c.completedCount}{c.appointmentsCount > c.completedCount ? <span className="muted small"> / {c.appointmentsCount} agend.</span> : null}</td>
                      <td data-label="Último agendamento">{c.lastAppointmentAt ? dateOnly(c.lastAppointmentAt) : c.nextAppointmentAt ? <span className="muted">Próximo: {dateOnly(c.nextAppointmentAt)}</span> : '—'}</td>
                      <td data-label="Situação"><span className={`badge ${c.active ? 'badge-ok' : 'badge-off'}`}>{c.active ? 'Ativo' : 'Inativo'}</span></td>
                      <td className="cell-actions nowrap">
                        <Button size="sm" icon={Eye} onClick={() => setViewing(c)} aria-label={`Ver ${c.name}`}>Ver</Button>{' '}
                        <Button size="sm" icon={Pencil} onClick={() => setEditing(c)} aria-label={`Editar ${c.name}`}>Editar</Button>{' '}
                        <Button size="sm" variant={c.active ? 'danger' : 'default'} icon={Power} onClick={() => toggleActive(c)}>{c.active ? 'Desativar' : 'Reativar'}</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onChange={setPage} />
          </>
        ))}
      </div>

      {editing && (
        <ClientForm client={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); refresh(); }} />
      )}
      {viewing && <ClientDetail client={viewing} onClose={() => setViewing(null)} onEdit={() => { setEditing(viewing); setViewing(null); }} />}
    </>
  );
}

function ClientForm({ client, onClose, onSaved }) {
  const toast = useToast();
  const [form, setForm] = useState({ name: client?.name || '', email: client?.email || '', phone: client?.phone || '', active: client?.active ?? true });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (client) {
        // Campo vazio vira null (apaga); a API aceita null em e-mail e telefone.
        await api.patch(`/clients/${client.id}`, { name: form.name.trim(), email: form.email.trim() || null, phone: form.phone.trim() || null, active: form.active });
      } else {
        await api.post('/clients', cleanParams({ name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() }));
      }
      toast.success(client ? 'Cliente atualizado.' : 'Cliente cadastrado.');
      onSaved();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={client ? 'Editar cliente' : 'Novo cliente'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <Alert error={error} />
        <Field label="Nome"><input value={form.name} onChange={set('name')} required minLength={2} autoFocus /></Field>
        <Field label="E-mail (opcional)"><input type="email" value={form.email} onChange={set('email')} /></Field>
        <Field label="Telefone (opcional)"><input value={form.phone} onChange={set('phone')} placeholder="(41) 99999-9999" /></Field>
        {client && (
          <label className="check"><input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} /> Cliente ativo</label>
        )}
        <div className="actions">
          <Button onClick={onClose}>Cancelar</Button>
          <Button type="submit" variant="primary" loading={busy}>Salvar</Button>
        </div>
      </form>
    </Modal>
  );
}

// Detalhe do cliente: dados do cadastro + histórico REAL (agendamentos e pagamentos) vindo da API.
function ClientDetail({ client, onClose, onEdit }) {
  const appointments = useFetch(() => api.get('/appointments', { params: { clientId: client.id, pageSize: 10, order: 'desc' } }), [client.id]);
  const payments = useFetch(() => api.get('/payments', { params: { clientId: client.id, pageSize: 10 } }), [client.id]);

  return (
    <Modal title="Detalhes do cliente" onClose={onClose} wide>
      <div className="cell-person" style={{ marginBottom: '1rem' }}>
        <Avatar name={client.name} size="lg" />
        <div>
          <h3 style={{ margin: 0 }}>{client.name}</h3>
          <span className={`badge ${client.active ? 'badge-ok' : 'badge-off'}`}>{client.active ? 'Ativo' : 'Inativo'}</span>
        </div>
      </div>
      <dl className="details">
        <dt>E-mail</dt><dd>{client.email || '—'}</dd>
        <dt>Telefone</dt><dd>{client.phone || '—'}</dd>
        <dt>Cliente desde</dt><dd>{dateOnly(client.createdAt)}</dd>
        <dt>Acesso ao sistema</dt><dd>{client.userId ? 'Tem conta de acesso' : 'Cadastrado pela empresa (sem conta de acesso)'}</dd>
        <dt>Atendimentos</dt><dd>{client.completedCount} concluído(s) de {client.appointmentsCount} agendamento(s)</dd>
        <dt>Próximo agendamento</dt><dd>{client.nextAppointmentAt ? dateTime(client.nextAppointmentAt) : '—'}</dd>
      </dl>

      <h4>Últimos agendamentos</h4>
      <Alert error={appointments.error} />
      {appointments.loading && !appointments.data ? <Spinner /> : appointments.data && (appointments.data.data.length === 0 ? (
        <p className="muted">Nenhum agendamento ainda.</p>
      ) : (
        <div className="table-wrap"><table>
          <thead><tr><th>Quando</th><th>Serviço</th><th>Profissional</th><th>Valor</th><th>Status</th></tr></thead>
          <tbody>{appointments.data.data.map((a) => (
            <tr key={a.id}><td>{dateTime(a.startsAt)}</td><td>{a.service.name}</td><td>{a.professional.name}</td><td>{money(a.price)}</td><td><StatusBadge status={a.status} /></td></tr>
          ))}</tbody>
        </table></div>
      ))}

      <h4>Pagamentos</h4>
      <Alert error={payments.error} />
      {payments.loading && !payments.data ? <Spinner /> : payments.data && (payments.data.data.length === 0 ? (
        <p className="muted">Nenhum pagamento ainda.</p>
      ) : (
        <div className="table-wrap"><table>
          <thead><tr><th>Atendimento</th><th>Devido</th><th>Pago</th><th>Em aberto</th><th>Situação</th></tr></thead>
          <tbody>{payments.data.data.map((p) => (
            <tr key={p.id}><td>{dateTime(p.appointment?.startsAt)}</td><td>{money(p.amountDue)}</td><td>{money(p.paidAmount)}</td><td>{money(p.outstanding)}</td>
              <td><span className={`badge badge-pay-${p.status}`}>{PAYMENT_STATUS_LABELS[p.status]}</span></td></tr>
          ))}</tbody>
        </table></div>
      ))}

      <div className="actions">
        <Link className="btn" to={`/agendamentos/novo?clientId=${client.id}`}><Plus size={16} /> Novo agendamento</Link>
        <Button variant="primary" icon={Pencil} onClick={onEdit}>Editar</Button>
      </div>
    </Modal>
  );
}
