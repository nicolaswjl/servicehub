import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Info, XCircle, X } from 'lucide-react';
import { getErrorMessage } from '../../services/api.js';

const ToastContext = createContext(null);
const ICONS = { success: CheckCircle2, error: XCircle, info: Info };

// Avisos rápidos no canto da tela ("Cliente salvo", "Erro ao cancelar"...).
//   const toast = useToast();
//   toast.success('Salvo!');   toast.error(erroDoAxios);   toast.info('...');
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id) => setItems((list) => list.filter((t) => t.id !== id)), []);

  const push = useCallback((type, content) => {
    const id = nextId.current++;
    // Se vier um erro do axios, mostramos a mensagem da API; se vier texto, mostramos o texto.
    const message = typeof content === 'string' ? content : getErrorMessage(content);
    setItems((list) => [...list.slice(-3), { id, type, message }]);
    setTimeout(() => dismiss(id), type === 'error' ? 7000 : 3800);
  }, [dismiss]);

  const api = useMemo(
    () => ({ success: (m) => push('success', m), error: (m) => push('error', m), info: (m) => push('info', m) }),
    [push]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div className="toasts" aria-live="polite">
        {items.map((t) => {
          const Icon = ICONS[t.type];
          return (
            <div key={t.id} className={`toast ${t.type}`} role={t.type === 'error' ? 'alert' : 'status'}>
              <Icon size={18} />
              <span style={{ flex: 1 }}>{t.message}</span>
              <button className="alert-close" onClick={() => dismiss(t.id)} aria-label="Fechar aviso"><X size={14} /></button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

// Fora do provider (ex.: testes isolados) devolve funções que não fazem nada, em vez de quebrar.
export function useToast() {
  return useContext(ToastContext) || { success() {}, error() {}, info() {} };
}
