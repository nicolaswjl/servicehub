import { getErrorMessage } from '../../services/api.js';

// Mostra uma mensagem de erro (passando o erro do axios) ou de sucesso/aviso (passando "children").
export default function Alert({ error, type = 'error', children, onClose }) {
  const text = error ? getErrorMessage(error) : children;
  if (!text) return null;
  return (
    <div className={`alert alert-${error ? 'error' : type}`} role={type === 'error' || error ? 'alert' : 'status'}>
      <span>{text}</span>
      {onClose && (
        <button type="button" className="alert-close" onClick={onClose} aria-label="Fechar">×</button>
      )}
    </div>
  );
}
