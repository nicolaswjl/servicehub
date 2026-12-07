// Botão com estados: carregando (mostra o giro e bloqueia cliques), ícone opcional e variantes.
// variant: 'default' | 'primary' | 'danger' | 'ghost'
export default function Button({ variant = 'default', loading = false, icon: Icon, size, className = '', children, disabled, type = 'button', ...rest }) {
  const classes = ['btn', variant !== 'default' && `btn-${variant}`, size === 'sm' && 'btn-sm', loading && 'loading', className].filter(Boolean).join(' ');
  return (
    <button type={type} className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {Icon && <Icon size={size === 'sm' ? 14 : 16} className="icon" aria-hidden="true" />}
      {children}
    </button>
  );
}
