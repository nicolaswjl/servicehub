import { useState } from 'react';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from './ui/Alert.jsx';
import Field from './ui/Field.jsx';
import Modal from './ui/Modal.jsx';
import Spinner from './ui/Spinner.jsx';
import { dateTime, ENTRY_TYPE_LABELS, METHOD_LABELS, money, parseMoneyInput, PAYMENT_STATUS_LABELS } from '../utils/format.js';

// Detalhe de um pagamento com seus lançamentos. O administrador também registra recebimentos/estornos.
export default function PaymentModal({ id, canRegister, onClose, onChanged }) {
  const { data, loading, error, reload } = useFetch(() => api.get(`/payments/${id}`), [id]);
  const p = data?.payment;
  const [form, setForm] = useState({ type: 'RECEIPT', amount: '', method: 'PIX', note: '' });
  // Chave de idempotência: se a pessoa clicar duas vezes (ou a rede repetir), a API não lança em duplicidade.
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const amount = parseMoneyInput(form.amount);
    if (!(amount > 0)) { setActionError({ response: { data: { message: 'Informe um valor maior que zero.' } } }); return; }
    setBusy(true); setActionError(null);
    try {
      await api.post(`/payments/${id}/entries`, {
        type: form.type, amount, method: form.method, idempotencyKey: key,
        ...(form.note.trim() ? { note: form.note.trim() } : {}),
      });
      setForm((f) => ({ ...f, amount: '', note: '' }));
      setKey(crypto.randomUUID());
      await reload();
      onChanged?.();
    } catch (err) { setActionError(err); } finally { setBusy(false); }
  }

  return (
    <Modal title="Pagamento" onClose={onClose} wide>
      <Alert error={error} />
      {loading && !p && <Spinner />}
      {p && (
        <>
          <dl className="details">
            <dt>Serviço</dt><dd>{p.appointment?.service?.name} — {dateTime(p.appointment?.startsAt)}</dd>
            <dt>Cliente</dt><dd>{p.client?.name}</dd>
            <dt>Situação</dt><dd><span className={`badge badge-pay-${p.status}`}>{PAYMENT_STATUS_LABELS[p.status]}</span></dd>
            <dt>Valor devido</dt><dd>{money(p.amountDue)}</dd>
            <dt>Valor pago</dt><dd>{money(p.paidAmount)}</dd>
            <dt>Em aberto</dt><dd>{money(p.outstanding)}</dd>
          </dl>

          <h4>Lançamentos</h4>
          {p.entries?.length ? (
            <div className="table-wrap"><table>
              <thead><tr><th>Quando</th><th>Tipo</th><th>Forma</th><th>Valor</th>{canRegister && <th>Observação</th>}</tr></thead>
              <tbody>{p.entries.map((en) => (
                <tr key={en.id}><td>{dateTime(en.occurredAt)}</td><td>{ENTRY_TYPE_LABELS[en.type]}</td><td>{METHOD_LABELS[en.method]}</td>
                  <td>{en.type === 'REFUND' ? '−' : ''}{money(en.amount)}</td>{canRegister && <td>{en.note || '—'}</td>}</tr>
              ))}</tbody>
            </table></div>
          ) : <p className="muted">Nenhum lançamento ainda.</p>}

          {canRegister && (
            <form className="form" onSubmit={submit}>
              <h4>Registrar lançamento</h4>
              <Alert error={actionError} />
              <div className="row">
                <Field label="Tipo"><select value={form.type} onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}><option value="RECEIPT">Recebimento</option><option value="REFUND">Estorno</option></select></Field>
                <Field label="Valor (R$)"><input inputMode="decimal" required value={form.amount} onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} placeholder="0,00" /></Field>
                <Field label="Forma"><select value={form.method} onChange={(e) => setForm((f) => ({ ...f, method: e.target.value }))}>{Object.entries(METHOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              </div>
              <Field label="Observação (opcional)"><input maxLength={300} value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} /></Field>
              <div className="actions"><button className="btn btn-primary" disabled={busy}>{busy ? 'Registrando...' : 'Registrar'}</button></div>
            </form>
          )}
        </>
      )}
    </Modal>
  );
}
