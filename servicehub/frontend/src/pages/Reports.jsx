import { useState } from 'react';
import { api } from '../services/api.js';
import { downloadCsv } from '../utils/download.js';
import useFetch from '../hooks/useFetch.js';
import Alert from '../components/ui/Alert.jsx';
import Field from '../components/ui/Field.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import { cleanParams, endOfDayISO, METHOD_LABELS, money, startOfDayISO, STATUS_LABELS, ENTRY_TYPE_LABELS, todayInput } from '../utils/format.js';

const REPORTS = {
  appointments: {
    label: 'Agendamentos', path: '/reports/appointments',
    columns: [['Data e hora', (r) => r.startsAtLocal], ['Cliente', (r) => r.client], ['Profissional', (r) => r.professional], ['Serviço', (r) => r.service], ['Status', (r) => STATUS_LABELS[r.status] || r.status], ['Valor', (r) => money(r.price)]],
    totals: (t) => `${t.count} agendamento(s) • concluídos: ${money(t.completedValue)}`,
  },
  payments: {
    label: 'Pagamentos', path: '/reports/payments',
    columns: [['Data e hora', (r) => r.occurredAtLocal], ['Cliente', (r) => r.client], ['Serviço', (r) => r.service], ['Tipo', (r) => ENTRY_TYPE_LABELS[r.type]], ['Forma', (r) => METHOD_LABELS[r.method]], ['Valor', (r) => `${r.type === 'REFUND' ? '−' : ''}${money(r.amount)}`]],
    totals: (t) => `${t.count} lançamento(s) • líquido: ${money(t.net)}`,
  },
  expenses: {
    label: 'Despesas', path: '/reports/expenses',
    columns: [['Data e hora', (r) => r.incurredAtLocal], ['Descrição', (r) => r.description], ['Categoria', (r) => r.category], ['Forma', (r) => (r.method ? METHOD_LABELS[r.method] : '—')], ['Valor', (r) => money(r.amount)]],
    totals: (t) => `${t.count} despesa(s) • total: ${money(t.total)}`,
  },
};

export default function Reports() {
  const [kind, setKind] = useState('appointments');
  const [from, setFrom] = useState(todayInput(-29));
  const [to, setTo] = useState(todayInput());
  const [downloadError, setDownloadError] = useState(null);
  const rep = REPORTS[kind];
  const params = cleanParams({ from: startOfDayISO(from), to: endOfDayISO(to) });
  const { data, loading, error } = useFetch(() => api.get(rep.path, { params: { ...params, format: 'json' } }), [kind, from, to]);

  async function downloadReport() {
    setDownloadError(null);
    try {
      await downloadCsv(rep.path, params, `${kind}.csv`);
    } catch (err) {
      setDownloadError({ response: { data: { message: err.message } } });
    }
  }

  return (
    <>
      <PageHeader title="Relatórios" subtitle="Consulte na tela ou exporte em CSV (abre no Excel)" />
      <div className="tabs">
        {Object.entries(REPORTS).map(([k, r]) => <button key={k} className={kind === k ? 'tab active' : 'tab'} onClick={() => setKind(k)}>{r.label}</button>)}
      </div>
      <div className="card filters">
        <Field label="De"><input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="Até"><input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></Field>
        <button className="btn btn-primary" onClick={downloadReport}>Baixar CSV</button>
      </div>
      <Alert error={error || downloadError} />
      {loading && !data && <Spinner />}
      {data && (
        <div className="card">
          <p><strong>{rep.totals(data.totals)}</strong></p>
          {data.data.length === 0 ? <p className="muted">Nenhum registro no período.</p> : (
            <div className="table-wrap"><table>
              <thead><tr>{rep.columns.map(([h]) => <th key={h}>{h}</th>)}</tr></thead>
              <tbody>{data.data.map((r, i) => <tr key={r.id || i}>{rep.columns.map(([h, fn]) => <td key={h}>{fn(r)}</td>)}</tr>)}</tbody>
            </table></div>
          )}
        </div>
      )}
    </>
  );
}
