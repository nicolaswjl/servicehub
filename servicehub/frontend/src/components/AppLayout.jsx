import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3, Bell, CalendarCheck, CalendarDays, Clock, LayoutDashboard, LogOut, Menu, Receipt, Scissors,
  Settings, ShieldCheck, Sparkles, UserRound, Users, Wallet,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../services/api.js';
import { ROLE_LABELS } from '../utils/format.js';
import Avatar from './ui/Avatar.jsx';

// Menu por perfil. (O backend é quem realmente bloqueia; o menu só evita mostrar o que não serve.)
const ALL = ['ADMIN', 'PROFESSIONAL', 'CLIENT'];
const MENU = [
  { group: 'Geral' },
  { to: '/', label: 'Início', icon: LayoutDashboard, roles: ALL, end: true },
  { to: '/agenda', label: 'Agenda', icon: CalendarDays, roles: ALL },
  { to: '/agendamentos', label: 'Agendamentos', icon: CalendarCheck, roles: ALL },
  { group: 'Cadastros', roles: ['ADMIN', 'CLIENT'] },
  { to: '/clientes', label: 'Clientes', icon: Users, roles: ['ADMIN'] },
  { to: '/profissionais', label: 'Profissionais', icon: UserRound, roles: ['ADMIN', 'CLIENT'] },
  { to: '/servicos', label: 'Serviços', icon: Scissors, roles: ALL },
  { to: '/meus-horarios', label: 'Meus horários', icon: Clock, roles: ['PROFESSIONAL'] },
  { group: 'Gestão', roles: ['ADMIN', 'CLIENT'] },
  { to: '/financeiro', label: 'Financeiro', icon: Wallet, roles: ['ADMIN'] },
  { to: '/pagamentos', label: 'Meus pagamentos', icon: Receipt, roles: ['CLIENT'] },
  { to: '/relatorios', label: 'Relatórios', icon: BarChart3, roles: ['ADMIN'] },
  { to: '/auditoria', label: 'Auditoria', icon: ShieldCheck, roles: ['ADMIN'] },
  { group: 'Conta' },
  { to: '/notificacoes', label: 'Notificações', icon: Bell, roles: ALL, badge: true },
  { to: '/conta', label: 'Minha conta', icon: Settings, roles: ALL },
];

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  // Fecha o menu no celular ao trocar de página.
  useEffect(() => { setOpen(false); }, [location.pathname]);

  // Contador de notificações não lidas (atualiza a cada minuto e quando a tela avisa que mudou).
  useEffect(() => {
    let alive = true;
    const load = () =>
      api.get('/notifications/unread-count').then((r) => alive && setUnread(r.data.unread)).catch(() => {});
    load();
    const timer = setInterval(load, 60000);
    window.addEventListener('notifications-changed', load);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener('notifications-changed', load);
    };
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  // Monta a lista visível: o título de um grupo só aparece junto com o primeiro item que o usuário pode ver.
  const visible = [];
  let pendingGroup = null;
  for (const item of MENU) {
    if (item.group) {
      pendingGroup = item;
    } else if (item.roles.includes(user.role)) {
      if (pendingGroup) {
        visible.push(pendingGroup);
        pendingGroup = null;
      }
      visible.push(item);
    }
  }

  return (
    <div className="layout">
      <header className="topbar">
        <button className="btn btn-ghost btn-icon" onClick={() => setOpen((o) => !o)} aria-label="Abrir menu"><Menu size={20} /></button>
        <span>ServiceHub</span>
      </header>
      <div className={`scrim ${open ? 'show' : ''}`} onClick={() => setOpen(false)} />

      <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <span className="brand-mark"><Sparkles size={18} /></span>
          ServiceHub
        </div>
        <nav aria-label="Menu principal">
          {visible.map((item) => item.group ? (
            <div key={`g-${item.group}`} className="nav-group">{item.group}</div>
          ) : (
            <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => (isActive ? 'active' : '')}>
              <item.icon size={18} className="icon" aria-hidden="true" />
              <span className="nav-label">{item.label}</span>
              {item.badge && unread > 0 && <span className="count">{unread > 99 ? '99+' : unread}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="userbox">
          <Avatar name={user.name} size="sm" />
          <div className="who">
            <strong>{user.name}</strong>
            <small>{ROLE_LABELS[user.role]}</small>
          </div>
          <button className="btn btn-icon" onClick={handleLogout} aria-label="Sair" title="Sair"><LogOut size={16} /></button>
        </div>
      </aside>

      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
