import Field from './Field.jsx';

export default function ListFilters({ state, searchLabel = 'Buscar' }) {
  return (
    <div className="card filters">
      <Field label={searchLabel}><input value={state.search} onChange={(e) => state.onSearch(e.target.value)} placeholder="Digite para buscar" /></Field>
      <Field label="Situação">
        <select value={state.active} onChange={(e) => state.onActive(e.target.value)}>
          <option value="">Todos</option>
          <option value="true">Ativos</option>
          <option value="false">Inativos</option>
        </select>
      </Field>
    </div>
  );
}
