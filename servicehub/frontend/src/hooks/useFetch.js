import { useCallback, useEffect, useRef, useState } from 'react';

// Busca dados quando os parâmetros mudam. "load" é uma função que devolve uma Promise do axios.
// Devolve { data, loading, error, reload }. Respostas antigas (de buscas já substituídas) são ignoradas.
export default function useFetch(load, deps = []) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const counter = useRef(0);
  const loadRef = useRef(load);
  loadRef.current = load;

  const run = useCallback(() => {
    const id = ++counter.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    Promise.resolve()
      .then(() => loadRef.current())
      .then((res) => id === counter.current && setState({ data: res?.data ?? res, loading: false, error: null }))
      .catch((error) => id === counter.current && setState((s) => ({ data: s.data, loading: false, error })));
  }, []);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(run, deps);

  return { ...state, reload: run };
}
