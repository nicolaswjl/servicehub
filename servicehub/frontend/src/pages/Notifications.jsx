import { useState } from 'react';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from '../components/ui/Alert.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import { dateTime } from '../utils/format.js';

// Avisa o menu lateral para atualizar o contador de não lidas.
const notifyChanged = () => window.dispatchEvent(new Event('notifications-changed'));

export default function Notifications() {
  const [page, setPage] = useState(1);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [actionError, setActionError] = useState(null);
  const { data, loading, error, reload } = useFetch(
    () => api.get('/notifications', { params: { page, pageSize: 20, unread: String(onlyUnread) } }),
    [page, onlyUnread]
  );

  async function run(fn) {
    setActionError(null);
    try { await fn(); await reload(); notifyChanged(); } catch (err) { setActionError(err); }
  }

  return (
    <>
      <PageHeader title="Notificações" subtitle={data ? `${data.unread} não lida(s)` : undefined}>
        <label className="check"><input type="checkbox" checked={onlyUnread} onChange={(e) => { setOnlyUnread(e.target.checked); setPage(1); }} /> Só não lidas</label>
        <button className="btn" disabled={!data?.unread} onClick={() => run(() => api.post('/notifications/read-all'))}>Marcar todas como lidas</button>
      </PageHeader>
      <Alert error={error || actionError} />
      {loading && !data && <Spinner />}
      {data && (
        <div className="card">
          {data.data.length === 0 ? <p className="muted">Nenhuma notificação.</p> : (
            <ul className="notifications">
              {data.data.map((n) => (
                <li key={n.id} className={n.readAt ? 'read' : 'unread'}>
                  <div>
                    <strong>{n.title}</strong>
                    <p>{n.message}</p>
                    <small className="muted">{dateTime(n.createdAt)}</small>
                  </div>
                  {!n.readAt && <button className="btn" onClick={() => run(() => api.post(`/notifications/${n.id}/read`))}>Marcar como lida</button>}
                </li>
              ))}
            </ul>
          )}
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </div>
      )}
    </>
  );
}
