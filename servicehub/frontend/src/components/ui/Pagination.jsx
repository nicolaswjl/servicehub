import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function Pagination({ page, pageSize, total, onChange }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return null;
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(page * pageSize, total);
  return (
    <div className="pagination">
      <span>Mostrando {first}–{last} de {total}</span>
      <div className="pages">
        <button className="btn btn-sm" disabled={page <= 1} onClick={() => onChange(page - 1)}><ChevronLeft size={14} /> Anterior</button>
        <span>Página {page} de {pages}</span>
        <button className="btn btn-sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>Próxima <ChevronRight size={14} /></button>
      </div>
    </div>
  );
}
