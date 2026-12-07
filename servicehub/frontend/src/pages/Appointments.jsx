import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from '../components/ui/Alert.jsx';
import Field from '../components/ui/Field.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import StatusBadge from '../components/ui/StatusBadge.jsx';
import AppointmentModal from '../components/AppointmentModal.jsx';
import { cleanParams, dateTime, endOfDayISO, money, startOfDayISO, STATUS_LABELS } from '../utils/format.js';

const PAGE_SIZE = 20;

export default function Appointments() {
  const { user } = useAuth();
  const [filters, setFilters] = useState({ status: '', from: '', to: '', order: 'desc' });
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState(null);

  const params = cleanParams({
    page, pageSize: PAGE_SIZE, status: filters.status, order: filters.order,
    from: startOfDayISO(filters.from), to: endOfDayISO(filters.to),
  });
  const { data, loading, error, reload } = useFetch(() => api.get('/appointments', { params }), [JSON.stringify(params)]);

  const setFilter = (key) => (e) => { setFilters((f) => ({ ...f, [key]: e.target.value })); setPage(1); };

  return (
    <>
      <PageHeader title="Agendamentos">
        {user.role !== 'PROFESSIONAL' && <Link className="btn btn-primary" to="/agendamentos/novo">Novo agendamento</Link>}
      </PageHeader>

      <div className="card filters">
        <Field label="Status">
          <select value={filters.status} onChange={setFilter('status')}>
            <option value="">Todos</option>
            {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="De"><input type="date" value={filters.from} onChange={setFilter('from')} /></Field>
        <Field label="Até"><input type="date" value={filters.to} onChange={setFilter('to')} /></Field>
        <Field label="Ordem">
          <select value={filters.order} onChange={setFilter('order')}>
            <option value="desc">Mais recentes primeiro</option>
            <option value="asc">Mais antigos primeiro</option>
          </select>
        </Field>
      </div>

      <Alert error={error} />
      {loading && !data && <Spinner />}
      {data && (
        <div className="card">
          {data.data.length === 0 ? <p className="muted">Nenhum agendamento encontrado.</p> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Quando</th><th>Serviço</th><th>Cliente</th><th>Profissional</th><th>Valor</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {data.data.map((a) => (
                    <tr key={a.id}>
                      <td>{dateTime(a.startsAt)}</td><td>{a.service.name}</td><td>{a.client.name}</td><td>{a.professional.name}</td>
                      <td>{money(a.price)}</td><td><StatusBadge status={a.status} /></td>
                      <td><button className="btn" onClick={() => setOpenId(a.id)}>Detalhes</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </div>
      )}

      {openId && <AppointmentModal id={openId} onClose={() => setOpenId(null)} onChanged={reload} />}
    </>
  );
}
