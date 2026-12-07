// Estado vazio com ícone, título e explicação (e, se quiser, um botão de ação em "children").
export default function EmptyState({ icon: Icon, title, children, card = false }) {
  return (
    <div className={`empty ${card ? 'card' : ''}`}>
      {Icon && <div className="empty-icon"><Icon size={26} /></div>}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}
