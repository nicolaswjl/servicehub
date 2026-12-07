import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';

// Campo de busca que só avisa a tela depois que a pessoa para de digitar (evita uma chamada à API por letra).
export default function SearchInput({ value, onChange, placeholder = 'Buscar...', delay = 350, label = 'Buscar' }) {
  const [text, setText] = useState(value);

  useEffect(() => { setText(value); }, [value]);
  useEffect(() => {
    if (text === value) return undefined;
    const timer = setTimeout(() => onChange(text), delay);
    return () => clearTimeout(timer);
  }, [text, value, onChange, delay]);

  return (
    <div className="search">
      <Search size={16} aria-hidden="true" />
      <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} aria-label={label} />
    </div>
  );
}
