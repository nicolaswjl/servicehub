import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Spinner from './ui/Spinner.jsx';

// Protege um grupo de rotas.
//  - sem login: vai para /login (guardando a página pedida para voltar depois);
//  - com login mas perfil errado: mostra "acesso negado" (o backend também bloqueia, isto é só a interface).
export default function ProtectedRoute({ roles }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <Spinner full />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  if (roles && !roles.includes(user.role)) {
    return (
      <div className="card empty">
        <h2>Acesso negado</h2>
        <p>Seu perfil não tem permissão para ver esta página.</p>
      </div>
    );
  }
  return <Outlet />;
}
