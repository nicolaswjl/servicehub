import { useState } from 'react';
import { CalendarCheck, CheckCircle2, CircleDollarSign, Clock, Hourglass, TrendingDown, TrendingUp, UserPlus, Wallet, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from '../components/ui/Alert.jsx';
import KpiCard from '../components/ui/KpiCard.jsx';
import { CardsSkeleton } from '../components/ui/Skeleton.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';
import Field from '../components/ui/Field.jsx';
import { dateTime, endOfDayISO, money, startOfDayISO, todayInput } from '../utils/format.js';

export default function Home() {
  const { user } = useAuth();
  if (user.role === 'ADMIN') return <AdminHome />;
  if (user.role === 'PROFESSIONAL') return <ProfessionalHome />;
  return <ClientHome />;
}

const Stat = ({ label, value, hint, icon, tone = 'blue' }) => <KpiCard icon={icon} tone={tone} label={label} value={value} hint={hint} />;

// "2026-12-03" ou ISO -> "03/12"
const shortDay = (d) => {
  const [, m, day] = String(d).slice(0, 10).split('-');
  return day && m ? `${day}/${m}` : String(d);
};

function PeriodPicker({ from, to, setFrom, setTo }) {
  return (
    <div className="filters">
      <Field label="De"><input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
      <Field label="Até"><input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
    </div>
  );
}

function AdminHome() {
  const [from, setFrom] = useState(todayInput(-29));
  const [to, setTo] = useState(todayInput());
  const { data, loading, error } = useFetch(
    () => api.get('/dashboard', { params: { from: startOfDayISO(from), to: endOfDayISO(to) } }),
    [from, to]
  );

  return (
    <>
      <PageHeader title="Painel da empresa" subtitle="Resumo do período escolhido">
        <PeriodPicker from={from} to={to} setFrom={setFrom} setTo={setTo} />
      </PageHeader>
      <Alert error={error} />
      {loading && !data && <CardsSkeleton count={8} height={86} />}
      {data && (
        <>
          <div className="grid stats">
            <Stat icon={CalendarCheck} tone="blue" label="Agendamentos" value={data.appointments.total} />
            <Stat icon={CheckCircle2} tone="green" label="Taxa de comparecimento" value={`${data.appointments.attendanceRate}%`} hint={`${data.appointments.byStatus.COMPLETED} concluídos`} />
            <Stat icon={XCircle} tone="red" label="Cancelamentos" value={`${data.appointments.cancellationRate}%`} hint={`Faltas: ${data.appointments.noShowRate}%`} />
            <Stat icon={UserPlus} tone="violet" label="Novos clientes" value={data.newClients} />
            <Stat icon={TrendingUp} tone="green" label="Receita líquida" value={money(data.finance.revenue)} hint={`Recebido ${money(data.finance.receipts)} − estornos ${money(data.finance.refunds)}`} />
            <Stat icon={TrendingDown} tone="red" label="Despesas" value={money(data.finance.expenses)} />
            <Stat icon={Wallet} tone="blue" label="Lucro estimado" value={money(data.finance.estimatedProfit)} />
            <Stat icon={Hourglass} tone="amber" label="A receber" value={money(data.finance.receivable)} />
          </div>

          <div className="grid two">
            <div className="card">
              <h3>Receita por dia</h3>
              {data.revenueByDay.length === 0 ? <p className="muted">Sem movimentações no período.</p> : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={data.revenueByDay.map((r) => ({ ...r, dia: shortDay(r.date), received: Number(r.received), refunded: Number(r.refunded) }))}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="dia" />
                    <YAxis />
                    <Tooltip formatter={(v) => money(v)} />
                    <Legend />
                    <Bar dataKey="received" name="Recebido" fill="#2563eb" />
                    <Bar dataKey="refunded" name="Estornado" fill="#dc2626" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="card">
              <h3>Agendamentos por dia</h3>
              {data.appointmentsByDay.length === 0 ? <p className="muted">Sem agendamentos no período.</p> : (
                <ResponsiveContainer width="100%" height={260}>
                  <BarChart data={data.appointmentsByDay.map((r) => ({ ...r, dia: shortDay(r.date) }))}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="dia" />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="total" name="Total" fill="#64748b" />
                    <Bar dataKey="completed" name="Concluídos" fill="#16a34a" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="grid two">
            <div className="card">
              <h3>Serviços mais realizados</h3>
              <RankTable rows={data.topServices} />
            </div>
            <div className="card">
              <h3>Profissionais com mais atendimentos</h3>
              <RankTable rows={data.topProfessionals} />
            </div>
          </div>
        </>
      )}
    </>
  );
}

const RankTable = ({ rows }) =>
  rows.length === 0 ? <p className="muted">Nenhum atendimento concluído no período.</p> : (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Nome</th><th>Concluídos</th><th>Valor</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.serviceId || r.professionalId}><td>{r.name}</td><td>{r.completed}</td><td>{money(r.value)}</td></tr>)}</tbody>
      </table>
    </div>
  );

function UpcomingList({ params, empty }) {
  const { data, loading, error } = useFetch(() => api.get('/appointments', { params }), [JSON.stringify(params)]);
  if (loading && !data) return <Spinner />;
  // Cancelados e faltas não interessam numa lista de "próximos".
  const rows = (data?.data || []).filter((a) => a.status !== 'CANCELLED' && a.status !== 'NO_SHOW');
  return (
    <>
      <Alert error={error} />
      {rows.length === 0 && data && <p className="muted">{empty}</p>}
      {rows.length > 0 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Quando</th><th>Serviço</th><th>Cliente</th><th>Profissional</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td>{dateTime(a.startsAt)}</td><td>{a.service.name}</td><td>{a.client.name}</td>
                  <td>{a.professional.name}</td><td><StatusBadge status={a.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function ProfessionalHome() {
  const [from, setFrom] = useState(todayInput(-29));
  const [to, setTo] = useState(todayInput());
  const { data, loading, error } = useFetch(
    () => api.get('/professionals/me/indicators', { params: { from: startOfDayISO(from), to: endOfDayISO(to) } }),
    [from, to]
  );
  const today = { from: startOfDayISO(todayInput()), to: endOfDayISO(todayInput()), order: 'asc', pageSize: 50 };

  return (
    <>
      <PageHeader title="Meu painel" subtitle="Seus atendimentos e indicadores"><PeriodPicker from={from} to={to} setFrom={setFrom} setTo={setTo} /></PageHeader>
      <div className="card">
        <h3>Agenda de hoje</h3>
        <UpcomingList params={today} empty="Você não tem atendimentos hoje." />
      </div>
      <Alert error={error} />
      {loading && !data && <Spinner />}
      {data && (
        <div className="grid stats">
          <Stat icon={CalendarCheck} tone="blue" label="Agendamentos no período" value={data.total} />
          <Stat icon={CheckCircle2} tone="green" label="Concluídos" value={data.completed} />
          <Stat icon={XCircle} tone="red" label="Faltas" value={data.noShow} />
          <Stat icon={XCircle} tone="amber" label="Cancelados" value={data.cancelled} />
          <Stat icon={CheckCircle2} tone="cyan" label="Comparecimento" value={`${data.attendanceRate}%`} />
          <Stat icon={CircleDollarSign} tone="green" label="Valor concluído" value={money(data.completedValue)} hint="Soma dos preços; não é o valor recebido" />
          <Stat icon={Clock} tone="violet" label="Duração média" value={data.avgActualDurationMinutes == null ? '—' : `${data.avgActualDurationMinutes} min`} />
        </div>
      )}
    </>
  );
}

function ClientHome() {
  const { user } = useAuth();
  const params = { from: new Date().toISOString(), order: 'asc', pageSize: 20 };
  return (
    <>
      <PageHeader title={`Olá, ${user.name.split(' ')[0]}!`} subtitle="Seus próximos agendamentos">
        <Link className="btn btn-primary" to="/agendamentos/novo">Novo agendamento</Link>
      </PageHeader>
      <div className="card">
        <UpcomingList params={params} empty="Você não tem agendamentos futuros." />
      </div>
    </>
  );
}
