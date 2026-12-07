import { useState } from 'react';
import { Area, AreaChart, Bar, CartesianGrid, ComposedChart, Legend, Line, Pie, PieChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ArrowDownLeft, ArrowUpRight, Download, Hourglass, PiggyBank, Plus, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from '../components/ui/Alert.jsx';
import Button from '../components/ui/Button.jsx';
import EmptyState from '../components/ui/EmptyState.jsx';
import Field from '../components/ui/Field.jsx';
import KpiCard, { percentChange } from '../components/ui/KpiCard.jsx';
import Modal from '../components/ui/Modal.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import { CardsSkeleton, Skeleton, TableSkeleton } from '../components/ui/Skeleton.jsx';
import { useToast } from '../components/ui/Toast.jsx';
import PaymentModal from '../components/PaymentModal.jsx';
import PeriodFilter from '../components/PeriodFilter.jsx';
import { downloadCsv } from '../utils/download.js';
import { apiRange, daysIn, presetRange, previousRange } from '../utils/period.js';
import { cleanParams, dateTime, METHOD_LABELS, money, parseMoneyInput, PAYMENT_STATUS_LABELS } from '../utils/format.js';

const COLORS = ['#2563eb', '#16a34a', '#f59e0b', '#7c3aed', '#06b6d4', '#ef4444', '#ec4899', '#64748b'];
const MAX_DAYS = 366; // limite da API para um período

export default function Finance() {
  const [tab, setTab] = useState('overview');
  return (
    <>
      <PageHeader title="Financeiro" subtitle="Receitas, despesas e lucro com os dados reais da sua empresa" />
      <div className="tabs" role="tablist">
        {[['overview', 'Visão geral'], ['movements', 'Movimentações'], ['payments', 'Pagamentos'], ['expenses', 'Despesas']].map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'tab active' : 'tab'} onClick={() => setTab(k)}>{label}</button>
        ))}
      </div>
      {tab === 'overview' && <Overview goTo={setTab} />}
      {tab === 'movements' && <Movements />}
      {tab === 'payments' && <Payments />}
      {tab === 'expenses' && <Expenses />}
    </>
  );
}

const initialPeriod = () => ({ preset: '30d', ...presetRange('30d') });

// Rótulo do eixo X: "03/12" (dia) ou "dez/26" (mês).
function tickLabel(date, granularity) {
  const [y, m, d] = date.split('-');
  if (granularity === 'month') return `${['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'][Number(m) - 1]}/${y.slice(2)}`;
  return `${d}/${m}`;
}

// Junta as categorias pequenas em "Outras" para a rosca não ficar ilegível.
function topSlices(rows, keyName, valueName, max = 7) {
  const sorted = rows.map((r) => ({ name: r[keyName], value: Number(r[valueName]) })).filter((r) => r.value > 0).sort((a, b) => b.value - a.value);
  if (sorted.length <= max) return sorted;
  const rest = sorted.slice(max).reduce((sum, r) => sum + r.value, 0);
  return [...sorted.slice(0, max), { name: 'Outras', value: Math.round(rest * 100) / 100 }];
}

function Donut({ data, empty }) {
  if (data.length === 0) return <EmptyState icon={PiggyBank} title="Sem dados">{empty}</EmptyState>;
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <>
      <ResponsiveContainer width="100%" height={220}>
        <PieChart>
          <Pie data={data} dataKey="value" nameKey="name" innerRadius={62} outerRadius={92} paddingAngle={2} stroke="none">
            {data.map((d, i) => <Cell key={d.name} fill={COLORS[i % COLORS.length]} />)}
          </Pie>
          <Tooltip formatter={(v) => money(v)} />
        </PieChart>
      </ResponsiveContainer>
      <div className="legend-list">
        {data.map((d, i) => (
          <div key={d.name}>
            <i style={{ background: COLORS[i % COLORS.length] }} />
            <span className="nm" title={d.name}>{d.name} <span className="muted">({Math.round((d.value / total) * 100)}%)</span></span>
            <strong>{money(d.value)}</strong>
          </div>
        ))}
      </div>
    </>
  );
}

function Overview({ goTo }) {
  const toast = useToast();
  const [period, setPeriod] = useState(initialPeriod);
  const [creatingExpense, setCreatingExpense] = useState(false);
  const [exporting, setExporting] = useState('');

  const tooLong = daysIn(period) > MAX_DAYS;
  const prev = previousRange(period);
  const granularity = daysIn(period) <= 62 ? 'day' : 'month';
  const key = `${period.from}_${period.to}`;

  const current = useFetch(() => (tooLong ? Promise.resolve(null) : api.get('/finance/summary', { params: apiRange(period) })), [key]);
  const previous = useFetch(() => (tooLong ? Promise.resolve(null) : api.get('/finance/summary', { params: apiRange(prev) })), [key]);
  const series = useFetch(() => (tooLong ? Promise.resolve(null) : api.get('/finance/timeseries', { params: { ...apiRange(period), granularity } })), [key]);

  const c = current.data;
  const p = previous.data;
  const points = (series.data?.points || []).map((pt) => ({
    label: tickLabel(pt.date, granularity), revenue: Number(pt.revenue), expenses: Number(pt.expenses), profit: Number(pt.profit),
  }));
  const hasData = points.some((pt) => pt.revenue !== 0 || pt.expenses !== 0);
  const hasPrevious = p && (Number(p.revenue) !== 0 || Number(p.expenses) !== 0);
  const delta = (cur, before, goodWhenUp) => {
    const pct = hasPrevious ? percentChange(cur, before) : null;
    return pct == null ? null : { pct, goodWhenUp };
  };

  async function exportCsv(kind) {
    setExporting(kind);
    try {
      await downloadCsv(`/reports/${kind}`, apiRange(period), `${kind}-${period.from}_a_${period.to}.csv`);
      toast.success('Arquivo gerado.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setExporting('');
    }
  }

  return (
    <>
      <div className="card flat" style={{ background: 'transparent', border: 0, padding: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <PeriodFilter value={period} onChange={setPeriod} />
          <div className="page-actions" style={{ marginBottom: '1rem' }}>
            <Button icon={Download} loading={exporting === 'payments'} onClick={() => exportCsv('payments')}>Pagamentos (CSV)</Button>
            <Button icon={Download} loading={exporting === 'expenses'} onClick={() => exportCsv('expenses')}>Despesas (CSV)</Button>
            <Button variant="primary" icon={Plus} onClick={() => setCreatingExpense(true)}>Nova despesa</Button>
          </div>
        </div>
      </div>

      {tooLong && <Alert>O período pode ter no máximo {MAX_DAYS} dias. Ajuste as datas.</Alert>}
      <Alert error={current.error || series.error} />

      {current.loading && !c ? <CardsSkeleton count={4} height={92} /> : c && (
        <div className="grid stats">
          <KpiCard icon={TrendingUp} tone="green" label="Receita líquida" value={money(c.revenue)}
            delta={delta(c.revenue, p?.revenue, true)} hint={hasPrevious ? `Anterior: ${money(p.revenue)}` : `Recebido ${money(c.receipts)} − estornos ${money(c.refunds)}`} />
          <KpiCard icon={TrendingDown} tone="red" label="Despesas" value={money(c.expenses)}
            delta={delta(c.expenses, p?.expenses, false)} hint={hasPrevious ? `Anterior: ${money(p.expenses)}` : undefined} />
          <KpiCard icon={Wallet} tone="blue" label="Lucro líquido" value={money(c.estimatedProfit)}
            delta={delta(c.estimatedProfit, p?.estimatedProfit, true)} hint="Receita líquida − despesas" />
          <KpiCard icon={Hourglass} tone="amber" label="A receber" value={money(c.receivable)} hint="Atendimentos do período ainda não pagos" />
        </div>
      )}
      {!hasPrevious && c && !tooLong && (
        <p className="muted small" style={{ marginTop: '-.25rem' }}>A comparação com o período anterior aparece quando houver movimentações nele ({prev.from.split('-').reverse().join('/')} a {prev.to.split('-').reverse().join('/')}).</p>
      )}

      <div className="grid two">
        <div className="card chart-card">
          <h3>Evolução de receitas e despesas</h3>
          <div className="sub">{granularity === 'day' ? 'Por dia' : 'Por mês'} · regime de caixa</div>
          {series.loading && !series.data ? <Skeleton height={260} /> : !hasData ? (
            <EmptyState icon={PiggyBank} title="Sem movimentações neste período">Quando houver recebimentos ou despesas, a evolução aparece aqui.</EmptyState>
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={points} margin={{ left: -10, right: 8 }}>
                <defs>
                  <linearGradient id="gRev" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#16a34a" stopOpacity={0.28} /><stop offset="100%" stopColor="#16a34a" stopOpacity={0} /></linearGradient>
                  <linearGradient id="gExp" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#ef4444" stopOpacity={0.22} /><stop offset="100%" stopColor="#ef4444" stopOpacity={0} /></linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e9f2" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} minTickGap={18} />
                <YAxis tickLine={false} axisLine={false} fontSize={12} tickFormatter={(v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : v)} />
                <Tooltip formatter={(v) => money(v)} />
                <Legend />
                <Area type="monotone" dataKey="revenue" name="Receita" stroke="#16a34a" strokeWidth={2.5} fill="url(#gRev)" />
                <Area type="monotone" dataKey="expenses" name="Despesas" stroke="#ef4444" strokeWidth={2.5} fill="url(#gExp)" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="card chart-card">
          <h3>Receitas × despesas</h3>
          <div className="sub">Comparação em cada {granularity === 'day' ? 'dia' : 'mês'}, com o lucro</div>
          {series.loading && !series.data ? <Skeleton height={260} /> : !hasData ? (
            <EmptyState icon={PiggyBank} title="Sem movimentações neste período" />
          ) : (
            <ResponsiveContainer width="100%" height={280}>
              <ComposedChart data={points} margin={{ left: -10, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e9f2" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={12} minTickGap={18} />
                <YAxis tickLine={false} axisLine={false} fontSize={12} tickFormatter={(v) => (Math.abs(v) >= 1000 ? `${Math.round(v / 100) / 10}k` : v)} />
                <Tooltip formatter={(v) => money(v)} />
                <Legend />
                <Bar dataKey="revenue" name="Receita" fill="#16a34a" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expenses" name="Despesas" fill="#ef4444" radius={[4, 4, 0, 0]} />
                <Line type="monotone" dataKey="profit" name="Lucro" stroke="#2563eb" strokeWidth={2.5} dot={false} />
              </ComposedChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <div className="grid two">
        <div className="card chart-card">
          <h3>Despesas por categoria</h3>
          <div className="sub">Despesas não anuladas do período</div>
          {current.loading && !c ? <Skeleton height={240} /> : c && <Donut data={topSlices(c.expensesByCategory, 'category', 'total')} empty="Nenhuma despesa no período." />}
        </div>
        <div className="card chart-card">
          <h3>Receita por forma de pagamento</h3>
          <div className="sub">Recebimentos menos estornos</div>
          {current.loading && !c ? <Skeleton height={240} /> : c && <Donut data={topSlices(c.byMethod.map((m) => ({ ...m, name: METHOD_LABELS[m.method] })), 'name', 'net')} empty="Nenhum recebimento no período." />}
        </div>
      </div>

      <p className="muted small">
        Os recebimentos de atendimentos são registrados em <button className="btn btn-ghost btn-sm" onClick={() => goTo('payments')}>Pagamentos</button>.
        Despesas podem ser cadastradas aqui ou em <button className="btn btn-ghost btn-sm" onClick={() => goTo('expenses')}>Despesas</button>.
      </p>

      {creatingExpense && <ExpenseForm onClose={() => setCreatingExpense(false)} onSaved={() => { setCreatingExpense(false); current.reload(); series.reload(); previous.reload(); }} />}
    </>
  );
}

const KINDS = { all: 'Tudo', receipts: 'Recebimentos', refunds: 'Estornos', expenses: 'Despesas' };

function Movements() {
  const [period, setPeriod] = useState(initialPeriod);
  const [kind, setKind] = useState('all');
  const [page, setPage] = useState(1);
  const params = { page, pageSize: 20, kind, ...apiRange(period) };
  const { data, loading, error } = useFetch(() => api.get('/finance/movements', { params }), [JSON.stringify(params)]);

  return (
    <>
      <div className="card">
        <PeriodFilter value={period} onChange={(v) => { setPeriod(v); setPage(1); }} />
        <div className="filters">
          <Field label="Tipo"><select value={kind} onChange={(e) => { setKind(e.target.value); setPage(1); }}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        </div>
      </div>
      <Alert error={error} />
      {loading && !data ? <div className="card"><TableSkeleton /></div> : data && (
        <div className="card">
          {data.data.length === 0 ? (
            <EmptyState icon={Wallet} title="Nenhuma movimentação no período">Recebimentos, estornos e despesas aparecem aqui.</EmptyState>
          ) : (
            <div className="table-wrap"><table className="table-stack">
              <thead><tr><th>Quando</th><th>Descrição</th><th>Categoria / forma</th><th className="num">Valor</th></tr></thead>
              <tbody>{data.data.map((m) => (
                <tr key={m.id}>
                  <td data-label="Quando" className="nowrap">{dateTime(m.date)}</td>
                  <td className="cell-main">
                    <div className="cell-person">
                      <span className={`mov-icon ${m.direction === 'IN' ? 'tone-green' : 'tone-red'}`}>{m.direction === 'IN' ? <ArrowDownLeft size={16} /> : <ArrowUpRight size={16} />}</span>
                      <div><strong>{m.description}</strong><small>{m.kind === 'RECEIPT' ? 'Recebimento' : m.kind === 'REFUND' ? 'Estorno' : 'Despesa'}{m.note ? ` · ${m.note}` : ''}</small></div>
                    </div>
                  </td>
                  <td data-label="Categoria / forma">{[m.category, m.method ? METHOD_LABELS[m.method] : null].filter(Boolean).join(' · ') || '—'}</td>
                  <td data-label="Valor" className={`num ${m.direction === 'IN' ? 'in' : 'out'}`}>{m.direction === 'IN' ? '+' : '−'} {money(m.amount)}</td>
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

function Payments() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState(null);
  const params = cleanParams({ page, pageSize: 20, status });
  const { data, loading, error, reload } = useFetch(() => api.get('/payments', { params }), [JSON.stringify(params)]);
  return (
    <>
      <div className="card filters">
        <Field label="Situação"><select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">Todas</option>{Object.entries(PAYMENT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      </div>
      <Alert error={error} />
      {loading && !data && <Spinner />}
      {data && (
        <div className="card">
          {data.data.length === 0 ? <p className="muted">Nenhum pagamento. Eles são criados automaticamente quando um atendimento é concluído.</p> : (
            <div className="table-wrap"><table>
              <thead><tr><th>Atendimento</th><th>Cliente</th><th>Serviço</th><th>Devido</th><th>Pago</th><th>Em aberto</th><th>Situação</th><th /></tr></thead>
              <tbody>{data.data.map((p) => (
                <tr key={p.id}><td>{dateTime(p.appointment?.startsAt)}</td><td>{p.client?.name}</td><td>{p.appointment?.service?.name}</td>
                  <td>{money(p.amountDue)}</td><td>{money(p.paidAmount)}</td><td>{money(p.outstanding)}</td>
                  <td><span className={`badge badge-pay-${p.status}`}>{PAYMENT_STATUS_LABELS[p.status]}</span></td>
                  <td><button className="btn" onClick={() => setOpenId(p.id)}>Abrir</button></td></tr>
              ))}</tbody>
            </table></div>
          )}
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </div>
      )}
      {openId && <PaymentModal id={openId} canRegister onClose={() => setOpenId(null)} onChanged={reload} />}
    </>
  );
}

function Expenses() {
  const toast = useToast();
  const [page, setPage] = useState(1);
  const [showVoided, setShowVoided] = useState(false);
  const [editing, setEditing] = useState(null);
  const [actionError, setActionError] = useState(null);
  const params = { page, pageSize: 20, includeVoided: String(showVoided) };
  const { data, loading, error, reload } = useFetch(() => api.get('/expenses', { params }), [JSON.stringify(params)]);

  async function voidExpense(x) {
    const reason = window.prompt('Motivo da anulação (mínimo de 3 caracteres):');
    if (!reason || reason.trim().length < 3) return;
    setActionError(null);
    try { await api.post(`/expenses/${x.id}/void`, { reason: reason.trim() }); toast.success('Despesa anulada.'); reload(); } catch (err) { setActionError(err); }
  }

  return (
    <>
      <div className="card filters">
        <label className="check"><input type="checkbox" checked={showVoided} onChange={(e) => { setShowVoided(e.target.checked); setPage(1); }} /> Mostrar anuladas</label>
        <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Nova despesa</Button>
      </div>
      <Alert error={error || actionError} />
      {loading && !data && <Spinner />}
      {data && (
        <div className="card">
          {data.data.length === 0 ? <p className="muted">Nenhuma despesa.</p> : (
            <div className="table-wrap"><table>
              <thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Forma</th><th>Valor</th><th /></tr></thead>
              <tbody>{data.data.map((x) => (
                <tr key={x.id} className={x.voidedAt ? 'voided' : ''}>
                  <td>{dateTime(x.incurredAt)}</td><td>{x.description}{x.voidedAt && <div className="muted small">Anulada: {x.voidReason}</div>}</td>
                  <td>{x.category}</td><td>{x.method ? METHOD_LABELS[x.method] : '—'}</td><td>{money(x.amount)}</td>
                  <td className="nowrap">{!x.voidedAt && (<><button className="btn" onClick={() => setEditing(x)}>Editar</button>{' '}<button className="btn btn-danger" onClick={() => voidExpense(x)}>Anular</button></>)}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={setPage} />
        </div>
      )}
      {editing && <ExpenseForm expense={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}

// Converte um ISO em "AAAA-MM-DDTHH:mm" no horário do navegador (formato do campo datetime-local).
const toLocalInput = (iso) => { const d = new Date(iso); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };

export function ExpenseForm({ expense, onClose, onSaved }) {
  const toast = useToast();
  // Sugestões: categorias já usadas nas despesas da empresa (vêm do banco).
  const categories = useFetch(() => api.get('/finance/categories'), []);
  const [form, setForm] = useState({
    description: expense?.description || '', category: expense?.category || '', amount: expense ? String(expense.amount).replace('.', ',') : '',
    incurredAt: expense ? toLocalInput(expense.incurredAt) : toLocalInput(new Date().toISOString()), method: expense?.method || '', note: expense?.note || '',
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    const amount = parseMoneyInput(form.amount);
    if (!(amount > 0)) { setError({ response: { data: { message: 'Informe um valor maior que zero.' } } }); return; }
    setBusy(true); setError(null);
    try {
      const base = { description: form.description.trim(), category: form.category.trim(), amount, incurredAt: new Date(form.incurredAt).toISOString() };
      if (expense) await api.patch(`/expenses/${expense.id}`, { ...base, method: form.method || null, note: form.note.trim() || null });
      else await api.post('/expenses', cleanParams({ ...base, method: form.method, note: form.note.trim() }));
      toast.success(expense ? 'Despesa atualizada.' : 'Despesa cadastrada.');
      onSaved();
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  return (
    <Modal title={expense ? 'Editar despesa' : 'Nova despesa'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <Alert error={error} />
        <Field label="Descrição"><input value={form.description} onChange={set('description')} required minLength={2} maxLength={160} /></Field>
        <div className="row">
          <Field label="Categoria">
            <input value={form.category} onChange={set('category')} required minLength={2} maxLength={60} placeholder="Aluguel, Materiais..." list="expense-categories" />
            <datalist id="expense-categories">{(categories.data?.data || []).map((c) => <option key={c.category} value={c.category} />)}</datalist>
          </Field>
          <Field label="Valor (R$)"><input inputMode="decimal" value={form.amount} onChange={set('amount')} required placeholder="0,00" /></Field>
        </div>
        <div className="row">
          <Field label="Data e hora"><input type="datetime-local" value={form.incurredAt} onChange={set('incurredAt')} required /></Field>
          <Field label="Forma de pagamento"><select value={form.method} onChange={set('method')}><option value="">Não informada</option>{Object.entries(METHOD_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        </div>
        <Field label="Observação (opcional)"><input maxLength={300} value={form.note} onChange={set('note')} /></Field>
        <div className="actions"><Button onClick={onClose}>Cancelar</Button><Button type="submit" variant="primary" loading={busy}>Salvar</Button></div>
      </form>
    </Modal>
  );
}
