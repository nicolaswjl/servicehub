import { useState } from 'react';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from '../components/ui/Alert.jsx';
import Field from '../components/ui/Field.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import { cleanParams, dateTime, endOfDayISO, ROLE_LABELS, startOfDayISO } from '../utils/format.js';

export default function Audit() {
  const [f, setF] = useState({ action: '', entity: '', from: '', to: '' });
  const [page, setPage] = useState(1);
  const params = cleanParams({ page, pageSize: 20, action: f.action.trim(), entity: f.entity.trim(), from: startOfDayISO(f.from), to: endOfDayISO(f.to) });
  const { data, loading, error } = useFetch(() => api.get('/audit-logs', { params }), [JSON.stringify(params)]);
  const set = (k) => (e) => { setF((x) => ({ ...x, [k]: e.target.value })); setPage(1); };

  return (
    <>
      <PageHeader title="Auditoria" subtitle="Registro das ações importantes feitas no sistema" />
      <div className="card filters">
        <Field label="Ação (ex.: USER_LOGIN)"><input value={f.action} onChange={set('action')} /></Field>
        <Field label="Entidade (ex.: Appointment)"><input value={f.entity} onChange={set('entity')} /></Field>
        <Field label="De"><input type="date" value={f.from} onChange={set('from')} /></Field>
        <Field label="Até"><input type="date" value={f.to} onChange={set('to')} /></Field>
      </div>
      <Alert error={error} />
      {loading && !data && <Spinner />}
      {data && (
        <div className="card">
          {data.data.length === 0 ? <p className="muted">Nenhum registro encontrado.</p> : (
            <div className="table-wrap"><table>
              <thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Entidade</th><th>Detalhes</th></tr></thead>
              <tbody>{data.data.map((r) => (
                <tr key={r.id}>
                  <td className="nowrap">{dateTime(r.createdAt)}</td>
                  <td>{r.actor ? `${r.actor.name} (${ROLE_LABELS[r.actor.role]})` : 'Sistema'}</td>
                  <td><code>{r.action}</code></td><td>{r.entity}</td>
                  {/* Texto puro: nunca interpretamos HTML vindo da API. */}
                  <td className="small"><code>{r.details ? JSON.stringify(r.details) : '—'}</code></td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </div>
      )}
    </>
  );
}
