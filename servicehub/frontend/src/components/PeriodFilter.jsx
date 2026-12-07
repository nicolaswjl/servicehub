import { PRESETS, presetRange } from '../utils/period.js';
import Field from './ui/Field.jsx';

// Atalhos de período + datas personalizadas. "value" = { preset, from, to } (datas inclusivas).
export default function PeriodFilter({ value, onChange }) {
  const pick = (key) => onChange(key === 'custom' ? { ...value, preset: 'custom' } : { preset: key, ...presetRange(key) });
  return (
    <div className="preset-bar">
      <div className="segmented" role="group" aria-label="Período">
        {PRESETS.map((p) => (
          <button key={p.key} type="button" className={value.preset === p.key ? 'active' : ''} onClick={() => pick(p.key)}>{p.label}</button>
        ))}
      </div>
      {value.preset === 'custom' && (
        <>
          <Field label="De"><input type="date" value={value.from} max={value.to} onChange={(e) => e.target.value && onChange({ ...value, from: e.target.value })} /></Field>
          <Field label="Até"><input type="date" value={value.to} min={value.from} onChange={(e) => e.target.value && onChange({ ...value, to: e.target.value })} /></Field>
        </>
      )}
    </div>
  );
}
