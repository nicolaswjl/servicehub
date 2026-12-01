import { useEffect, useState } from 'react';
import { api } from './services/api.js';

// Tela provisória da Etapa 2: só prova que front, API e banco se comunicam.
export default function App() {
  const [status, setStatus] = useState({ loading: true });

  useEffect(() => {
    api
      .get('/health/db')
      .then((res) => setStatus({ loading: false, ok: true, data: res.data }))
      .catch(() => setStatus({ loading: false, ok: false }));
  }, []);

  return (
    <main className="container">
      <h1>ServiceHub</h1>
      {status.loading && <p>Verificando conexão...</p>}
      {!status.loading && status.ok && (
        <p className="ok">API e banco de dados conectados.</p>
      )}
      {!status.loading && !status.ok && (
        <p className="erro">Não foi possível conectar à API ou ao banco.</p>
      )}
    </main>
  );
}
