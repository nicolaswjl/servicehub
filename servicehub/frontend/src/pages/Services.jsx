import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import useListState from '../components/ui/useListState.js';
import Alert from '../components/ui/Alert.jsx';
import Field from '../components/ui/Field.jsx';
import Modal from '../components/ui/Modal.jsx';
import Pagination from '../components/ui/Pagination.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import { cleanParams, money, parseMoneyInput } from '../utils/format.js';

export default function Services() {
  const { user } = useAuth();
  const isAdmin = user.role === 'ADMIN';
  const list = useListState();
  const [categoryId, setCategoryId] = useState('');
  const [editing, setEditing] = useState(null); // null | 'new' | serviço
  const [linking, setLinking] = useState(null);
  const [showCategories, setShowCategories] = useState(false);

  const categories = useFetch(() => api.get('/service-categories', { params: isAdmin ? {} : { active: 'true' } }), [showCategories]);
  const params = cleanParams({ page: list.page, pageSize: 20, search: list.search.trim(), categoryId, active: isAdmin ? list.active : '' });
  const { data, loading, error, reload } = useFetch(() => api.get('/services', { params }), [JSON.stringify(params)]);

  return (
    <>
      <PageHeader title="Serviços">
        {isAdmin && (
          <>
            <button className="btn" onClick={() => setShowCategories(true)}>Categorias</button>
            <button className="btn btn-primary" onClick={() => setEditing('new')}>Novo serviço</button>
          </>
        )}
      </PageHeader>

      <div className="card filters">
        <Field label="Buscar"><input value={list.search} onChange={(e) => list.onSearch(e.target.value)} placeholder="Nome ou descrição" /></Field>
        <Field label="Categoria">
          <select value={categoryId} onChange={(e) => { setCategoryId(e.target.value); list.setPage(1); }}>
            <option value="">Todas</option>
            {(categories.data?.data || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        {isAdmin && (
          <Field label="Situação">
            <select value={list.active} onChange={(e) => list.onActive(e.target.value)}>
              <option value="">Todos</option><option value="true">Ativos</option><option value="false">Inativos</option>
            </select>
          </Field>
        )}
      </div>

      <Alert error={error} />
      {loading && !data && <Spinner />}
      {data && (
        <div className="card">
          {data.data.length === 0 ? <p className="muted">Nenhum serviço encontrado.</p> : (
            <div className="table-wrap">
              <table>
                <thead><tr><th>Serviço</th><th>Categoria</th><th>Duração</th><th>Preço</th>{isAdmin && <th>Situação</th>}{isAdmin && <th />}</tr></thead>
                <tbody>
                  {data.data.map((s) => (
                    <tr key={s.id}>
                      <td><strong>{s.name}</strong>{s.description && <div className="muted small">{s.description}</div>}</td>
                      <td>{s.category?.name || '—'}</td><td>{s.durationMinutes} min</td><td>{money(s.price)}</td>
                      {isAdmin && <td><span className={`badge ${s.active ? 'badge-ok' : 'badge-off'}`}>{s.active ? 'Ativo' : 'Inativo'}</span></td>}
                      {isAdmin && (
                        <td className="nowrap">
                          <button className="btn" onClick={() => setEditing(s)}>Editar</button>{' '}
                          <button className="btn" onClick={() => setLinking(s)}>Profissionais</button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={list.setPage} />
        </div>
      )}

      {editing && <ServiceForm service={editing === 'new' ? null : editing} categories={categories.data?.data || []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      {linking && <ServiceProfessionals service={linking} onClose={() => setLinking(null)} />}
      {showCategories && <Categories onClose={() => { setShowCategories(false); reload(); }} />}
    </>
  );
}

function ServiceForm({ service, categories, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: service?.name || '', description: service?.description || '',
    price: service ? String(service.price).replace('.', ',') : '', durationMinutes: service?.durationMinutes ?? 30,
    categoryId: service?.categoryId || '', imageUrl: service?.imageUrl || '', active: service?.active ?? true,
  });
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    const price = parseMoneyInput(form.price);
    if (Number.isNaN(price)) { setError({ response: { data: { message: 'Preço inválido. Use números, ex.: 49,90' } } }); return; }
    setBusy(true); setError(null);
    try {
      if (service) {
        await api.patch(`/services/${service.id}`, {
          name: form.name.trim(), description: form.description.trim() || null, price,
          durationMinutes: Number(form.durationMinutes), categoryId: form.categoryId || null,
          imageUrl: form.imageUrl.trim() || null, active: form.active,
        });
      } else {
        await api.post('/services', cleanParams({
          name: form.name.trim(), description: form.description.trim(), price,
          durationMinutes: Number(form.durationMinutes), categoryId: form.categoryId, imageUrl: form.imageUrl.trim(),
        }));
      }
      onSaved();
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  return (
    <Modal title={service ? 'Editar serviço' : 'Novo serviço'} onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <Alert error={error} />
        <Field label="Nome"><input value={form.name} onChange={set('name')} required minLength={2} /></Field>
        <Field label="Descrição (opcional)"><textarea rows={2} maxLength={1000} value={form.description} onChange={set('description')} /></Field>
        <div className="row">
          <Field label="Preço (R$)"><input inputMode="decimal" value={form.price} onChange={set('price')} required placeholder="49,90" /></Field>
          <Field label="Duração (minutos)"><input type="number" min={5} max={720} step={5} value={form.durationMinutes} onChange={set('durationMinutes')} required /></Field>
        </div>
        <Field label="Categoria (opcional)">
          <select value={form.categoryId} onChange={set('categoryId')}>
            <option value="">Sem categoria</option>
            {categories.filter((c) => c.active || c.id === form.categoryId).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="URL da imagem (opcional)"><input type="url" value={form.imageUrl} onChange={set('imageUrl')} placeholder="https://..." /></Field>
        {service && <label className="check"><input type="checkbox" checked={form.active} onChange={(e) => setForm((f) => ({ ...f, active: e.target.checked }))} /> Serviço ativo</label>}
        <div className="actions">
          <button type="button" className="btn" onClick={onClose}>Cancelar</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Salvando...' : 'Salvar'}</button>
        </div>
      </form>
    </Modal>
  );
}

function ServiceProfessionals({ service, onClose }) {
  const pros = useFetch(() => api.get('/professionals', { params: { pageSize: 100, active: 'true' } }), []);
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // Não existe "listar profissionais de um serviço"; descobrimos pelo filtro professionalId da lista de serviços.
  useEffect(() => {
    if (!pros.data) return;
    let alive = true;
    Promise.all(
      pros.data.data.map((p) =>
        api.get('/services', { params: { pageSize: 100, professionalId: p.id } })
          .then((r) => (r.data.data.some((s) => s.id === service.id) ? p.id : null))
      )
    )
      .then((ids) => alive && setSelected(new Set(ids.filter(Boolean))))
      .catch((err) => alive && setError(err));
    return () => { alive = false; };
  }, [pros.data, service.id]);

  const toggle = (id) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  async function save() {
    setBusy(true); setError(null);
    try {
      await api.put(`/services/${service.id}/professionals`, { professionalIds: [...selected] });
      onClose();
    } catch (err) { setError(err); } finally { setBusy(false); }
  }

  return (
    <Modal title={`Quem executa: ${service.name}`} onClose={onClose}>
      <Alert error={pros.error || error} />
      {!selected && !error && <Spinner />}
      {selected && pros.data && (
        <div className="form">
          {pros.data.data.length === 0 ? <p className="muted">Nenhum profissional ativo cadastrado.</p> : (
            <div className="checks">
              {pros.data.data.map((p) => <label key={p.id} className="check"><input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} /> {p.name}</label>)}
            </div>
          )}
          <div className="actions">
            <button className="btn" onClick={onClose}>Cancelar</button>
            <button className="btn btn-primary" onClick={save} disabled={busy}>Salvar</button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function Categories({ onClose }) {
  const { data, loading, error, reload } = useFetch(() => api.get('/service-categories'), []);
  const [name, setName] = useState('');
  const [actionError, setActionError] = useState(null);

  const run = async (fn) => { setActionError(null); try { await fn(); await reload(); } catch (err) { setActionError(err); } };

  return (
    <Modal title="Categorias de serviço" onClose={onClose}>
      <Alert error={error || actionError} />
      {loading && !data && <Spinner />}
      {data && (
        <ul className="list">
          {data.data.map((c) => (
            <li key={c.id}>
              <span>{c.name} {!c.active && <span className="badge badge-off">Inativa</span>}</span>
              <span className="nowrap">
                <button className="btn" onClick={() => { const n = window.prompt('Novo nome da categoria:', c.name); if (n && n.trim().length >= 2) run(() => api.patch(`/service-categories/${c.id}`, { name: n.trim() })); }}>Renomear</button>{' '}
                <button className="btn" onClick={() => run(() => api.patch(`/service-categories/${c.id}`, { active: !c.active }))}>{c.active ? 'Desativar' : 'Ativar'}</button>
              </span>
            </li>
          ))}
          {data.data.length === 0 && <li className="muted">Nenhuma categoria ainda.</li>}
        </ul>
      )}
      <form className="filters" onSubmit={(e) => { e.preventDefault(); run(async () => { await api.post('/service-categories', { name: name.trim() }); setName(''); }); }}>
        <Field label="Nova categoria"><input value={name} onChange={(e) => setName(e.target.value)} required minLength={2} maxLength={120} /></Field>
        <button className="btn btn-primary">Adicionar</button>
      </form>
    </Modal>
  );
}
