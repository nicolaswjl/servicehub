// Círculo com as iniciais do nome. A cor vem de um cálculo simples sobre o nome (sempre a mesma para a mesma pessoa).
const PALETTE = [
  ['#dbe7ff', '#1d4ed8'], ['#dcf6e6', '#166534'], ['#fff1d6', '#92400e'],
  ['#f1e5ff', '#6b21a8'], ['#ffe4ea', '#9f1239'], ['#dcf7fb', '#155e75'],
];

export const initialsOf = (name = '') => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
};

export default function Avatar({ name, size }) {
  let hash = 0;
  for (const ch of name || '') hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const [bg, fg] = PALETTE[hash % PALETTE.length];
  return (
    <span className={`avatar ${size || ''}`} style={{ background: bg, color: fg }} aria-hidden="true">
      {initialsOf(name)}
    </span>
  );
}
