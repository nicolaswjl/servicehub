import { Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import AppLayout from './components/AppLayout.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Home from './pages/Home.jsx';
import Agenda from './pages/Agenda.jsx';
import Appointments from './pages/Appointments.jsx';
import NewAppointment from './pages/NewAppointment.jsx';
import Clients from './pages/Clients.jsx';
import Professionals from './pages/Professionals.jsx';
import ProfessionalDetail from './pages/ProfessionalDetail.jsx';
import MySchedule from './pages/MySchedule.jsx';
import Services from './pages/Services.jsx';
import Finance from './pages/Finance.jsx';
import MyPayments from './pages/MyPayments.jsx';
import Reports from './pages/Reports.jsx';
import Notifications from './pages/Notifications.jsx';
import Audit from './pages/Audit.jsx';
import Account from './pages/Account.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/cadastro" element={<Register />} />

      {/* Tudo abaixo exige login */}
      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route index element={<Home />} />
          <Route path="agenda" element={<Agenda />} />
          <Route path="agendamentos" element={<Appointments />} />
          <Route path="conta" element={<Account />} />
          <Route path="notificacoes" element={<Notifications />} />
          <Route path="servicos" element={<Services />} />

          <Route element={<ProtectedRoute roles={['ADMIN', 'CLIENT']} />}>
            <Route path="agendamentos/novo" element={<NewAppointment />} />
            <Route path="profissionais" element={<Professionals />} />
          </Route>

          <Route element={<ProtectedRoute roles={['ADMIN']} />}>
            <Route path="clientes" element={<Clients />} />
            <Route path="profissionais/:id" element={<ProfessionalDetail />} />
            <Route path="financeiro" element={<Finance />} />
            <Route path="relatorios" element={<Reports />} />
            <Route path="auditoria" element={<Audit />} />
          </Route>

          <Route element={<ProtectedRoute roles={['PROFESSIONAL']} />}>
            <Route path="meus-horarios" element={<MySchedule />} />
          </Route>

          <Route element={<ProtectedRoute roles={['CLIENT']} />}>
            <Route path="pagamentos" element={<MyPayments />} />
          </Route>
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
