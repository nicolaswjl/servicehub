import { useState } from 'react';

// Estado comum das listas: busca, filtro de ativos e página.
export default function useListState(initial = {}) {
  const [search, setSearch] = useState('');
  const [active, setActive] = useState('');
  const [page, setPage] = useState(1);
  return {
    search, active, page, setPage, ...initial,
    onSearch: (v) => { setSearch(v); setPage(1); },
    onActive: (v) => { setActive(v); setPage(1); },
  };
}
