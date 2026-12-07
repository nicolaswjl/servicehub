import { useState } from 'react';
import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from './ui/Alert.jsx';
import Spinner from './ui/Spinner.jsx';
import Field from './ui/Field.jsx';
import { todayInput } from '../utils/format.js';

// Escolha de dia e horário livre. Os horários vêm da API (/availability), que já considera o
// expediente do profissional, bloqueios, agendamentos existentes e o fuso da empresa.
export default function SlotPicker({ serviceId, professionalId, selected, onPick }) {
  const [date, setDate] = useState(todayInput());
  const enabled = Boolean(serviceId && professionalId);
  const { data, loading, error } = useFetch(
    () => (enabled ? api.get('/availability', { params: { serviceId, professionalId, date } }) : Promise.resolve(null)),
    [serviceId, professionalId, date]
  );

  return (
    <div>
      <Field label="Dia">
        <input type="date" value={date} min={todayInput()} onChange={(e) => { setDate(e.target.value); onPick(null); }} />
      </Field>
      <Alert error={error} />
      {loading && <Spinner label="Buscando horários..." />}
      {enabled && data && !loading && (
        data.slots.length === 0 ? (
          <p className="muted">Nenhum horário livre neste dia. Tente outro dia.</p>
        ) : (
          <>
            <p className="muted">Horários no fuso da empresa ({data.timezone}) — duração: {data.durationMinutes} min</p>
            <div className="slots">
              {data.slots.map((s) => (
                <button
                  type="button"
                  key={s.startsAt}
                  className={`slot ${selected === s.startsAt ? 'slot-active' : ''}`}
                  onClick={() => onPick(s.startsAt)}
                >
                  {s.time}
                </button>
              ))}
            </div>
          </>
        )
      )}
    </div>
  );
}
