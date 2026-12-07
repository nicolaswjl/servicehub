// Bloco cinza animado enquanto os dados carregam.
export function Skeleton({ height = 16, width = '100%', style }) {
  return <div className="skeleton" style={{ height, width, ...style }} aria-hidden="true" />;
}

export function CardsSkeleton({ count = 4, height = 110 }) {
  return (
    <div className="grid stats" role="status" aria-label="Carregando">
      {Array.from({ length: count }, (_, i) => <div key={i} className="card"><Skeleton height={height} /></div>)}
    </div>
  );
}

export function TableSkeleton({ rows = 6 }) {
  return (
    <div role="status" aria-label="Carregando" style={{ display: 'grid', gap: 10 }}>
      {Array.from({ length: rows }, (_, i) => <Skeleton key={i} height={38} />)}
    </div>
  );
}
