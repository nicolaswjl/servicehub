import { useEffect, useState } from 'react';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from './ui/Alert.jsx';
import Field from './ui/Field.jsx';
import Spinner from './ui/Spinner.jsx';
import { dateTime, WEEKDAYS } from '../utils/format.js';

const emptyDay = { works: false, start: '08:00', end: '18:00', breakStart: '', breakEnd: '' };

// Expediente semanal. canEdit=false mostra só a leitura (o profissional não edita o próprio expediente).
export function WorkingHours({ professionalId, canEdit }) {
  const { data, loading, error } = useFetch(() => api.get(`/professionals/${professionalId}/working-hours`), [professionalId]);
  const [rows, setRows] = useState(null);
  const [saveError, setSaveError] = useState(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  // Transforma a resposta da API (só os dias trabalhados) em 7 linhas, de domingo a sábado.
  useEffect(() => {
    if (!data) return;
    const next = WEEKDAYS.map(() => ({ ...emptyDay }));
    for (const d of data.days) {
      next[d.weekday] = { works: true, start: d.start, end: d.end, breakStart: d.breakStart || '', breakEnd: d.breakEnd || '' };
    }
    setRows(next);
  }, [data]);

  const update = (i, patch) => { setSaved(false); setRows((r) => r.map((row, idx) => (idx === i ? { ...row, ...patch } : row))); };

  async function save() {
    setBusy(true);
    setSaveError(null);
    setSaved(false);
    try {
      const days = rows
        .map((r, weekday) => ({ ...r, weekday }))
        .filter((r) => r.works)
        .map((r) => ({
          weekday: r.weekday, start: r.start, end: r.end,
          ...(r.breakStart && r.breakEnd ? { breakStart: r.breakStart, breakEnd: r.breakEnd } : {}),
        }));
      await api.put(`/professionals/${professionalId}/working-hours`, { days });
      setSaved(true);
    } catch (err) {
      setSaveError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h3>Expediente semanal</h3>
      <Alert error={error} />
      {loading && !rows && <Spinner />}
      {rows && (
        <>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Dia</th><th>Trabalha</th><th>Início</th><th>Fim</th><th>Intervalo (início)</th><th>Intervalo (fim)</th></tr></thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td>{WEEKDAYS[i]}</td>
                    <td><input type="checkbox" checked={r.works} disabled={!canEdit} onChange={(e) => update(i, { works: e.target.checked })} aria-label={`Trabalha ${WEEKDAYS[i]}`} /></td>
                    {['start', 'end', 'breakStart', 'breakEnd'].map((f) => (
                      <td key={f}><input type="time" value={r[f]} disabled={!canEdit || !r.works} onChange={(e) => update(i, { [f]: e.target.value })} /></td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {canEdit && (
            <>
              <Alert error={saveError} />
              <Alert type="success">{saved ? 'Expediente salvo.' : ''}</Alert>
              <div className="actions"><button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Salvando...' : 'Salvar expediente'}</button></div>
            </>
          )}
        </>
      )}
    </div>
  );
}

// Bloqueios de agenda (folga, férias, compromisso). Só o administrador cria/remove.
export function BlockedTimes({ professionalId, canEdit }) {
  const [from] = useState(() => new Date().toISOString());
  const { data, loading, error, reload } = useFetch(() => api.get(`/professionals/${professionalId}/blocked-times`, { params: { from } }), [professionalId, from]);
  const [form, setForm] = useState({ startsAt: '', endsAt: '', reason: '' });
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function add(e) {
    e.preventDefault();
    setBusy(true);
    setActionError(null);
    try {
      await api.post(`/professionals/${professionalId}/blocked-times`, {
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
        ...(form.reason.trim() ? { reason: form.reason.trim() } : {}),
      });
      setForm({ startsAt: '', endsAt: '', reason: '' });
      reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    if (!window.confirm('Remover este bloqueio?')) return;
    setActionError(null);
    try {
      await api.delete(`/professionals/${professionalId}/blocked-times/${id}`);
      reload();
    } catch (err) {
      setActionError(err);
    }
  }

  return (
    <div className="card">
      <h3>Bloqueios de agenda</h3>
      <Alert error={error || actionError} />
      {loading && !data && <Spinner />}
      {data && (data.data.length === 0 ? <p className="muted">Nenhum bloqueio futuro.</p> : (
        <ul className="list">
          {data.data.map((b) => (
            <li key={b.id}>
              <span>{dateTime(b.startsAt)} até {dateTime(b.endsAt)}{b.reason ? ` — ${b.reason}` : ''}</span>
              {canEdit && <button className="btn btn-danger" onClick={() => remove(b.id)}>Remover</button>}
            </li>
          ))}
        </ul>
      ))}
      {canEdit && (
        <form className="filters" onSubmit={add}>
          <Field label="Início"><input type="datetime-local" required value={form.startsAt} onChange={(e) => setForm((f) => ({ ...f, startsAt: e.target.value }))} /></Field>
          <Field label="Fim"><input type="datetime-local" required value={form.endsAt} onChange={(e) => setForm((f) => ({ ...f, endsAt: e.target.value }))} /></Field>
          <Field label="Motivo (opcional)"><input maxLength={200} value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} /></Field>
          <button className="btn btn-primary" disabled={busy}>Bloquear</button>
        </form>
      )}
    </div>
  );
}
