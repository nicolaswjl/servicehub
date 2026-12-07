export default function Spinner({ full = false, label = 'Carregando...' }) {
  return (
    <div className={full ? 'spinner-full' : 'spinner-inline'} role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" /> {label}
    </div>
  );
}
