import { useState } from 'react';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from '../components/ui/Alert.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import PaymentModal from '../components/PaymentModal.jsx';
import { dateTime, money, PAYMENT_STATUS_LABELS } from '../utils/format.js';

export default function MyPayments() {
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState(null);
  const { data, loading, error } = useFetch(() => api.get('/payments', { params: { page, pageSize: 20 } }), [page]);

  return (
    <>
      <PageHeader title="Meus pagamentos" subtitle="Cobranças dos seus atendimentos concluídos" />
      <Alert error={error} />
      {loading && !data && <Spinner />}
      {data && (
        <div className="card">
          {data.data.length === 0 ? <p className="muted">Você ainda não tem pagamentos.</p> : (
            <div className="table-wrap"><table>
              <thead><tr><th>Atendimento</th><th>Serviço</th><th>Devido</th><th>Pago</th><th>Situação</th><th /></tr></thead>
              <tbody>{data.data.map((p) => (
                <tr key={p.id}><td>{dateTime(p.appointment?.startsAt)}</td><td>{p.appointment?.service?.name}</td><td>{money(p.amountDue)}</td><td>{money(p.paidAmount)}</td>
                  <td><span className={`badge badge-pay-${p.status}`}>{PAYMENT_STATUS_LABELS[p.status]}</span></td>
                  <td><button className="btn" onClick={() => setOpenId(p.id)}>Detalhes</button></td></tr>
              ))}</tbody>
            </table></div>
          )}
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </div>
      )}
      {openId && <PaymentModal id={openId} canRegister={false} onClose={() => setOpenId(null)} />}
    </>
  );
}
