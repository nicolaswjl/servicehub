import { api } from '../services/api.js';
import useFetch from '../hooks/useFetch.js';
import Alert from '../components/ui/Alert.jsx';
import PageHeader from '../components/ui/PageHeader.jsx';
import Spinner from '../components/ui/Spinner.jsx';
import { BlockedTimes, WorkingHours } from '../components/Schedule.jsx';
import { money } from '../utils/format.js';

// Visão do profissional: expediente, bloqueios e serviços que ele atende (somente leitura).
export default function MySchedule() {
  const me = useFetch(() => api.get('/professionals/me'), []);
  const services = useFetch(() => api.get('/professionals/me/services'), []);
  const pro = me.data?.professional;

  return (
    <>
      <PageHeader title="Meus horários" subtitle="O expediente e os bloqueios são definidos pelo administrador" />
      <Alert error={me.error || services.error} />
      {me.loading && !pro && <Spinner />}
      {pro && (
        <>
          <WorkingHours professionalId={pro.id} canEdit={false} />
          <BlockedTimes professionalId={pro.id} canEdit={false} />
        </>
      )}
      <div className="card">
        <h3>Serviços que você atende</h3>
        {services.data && (services.data.data.length === 0 ? <p className="muted">Nenhum serviço vinculado a você ainda.</p> : (
          <ul className="list">{services.data.data.map((s) => <li key={s.id}><span>{s.name} — {s.durationMinutes} min</span><span>{money(s.price)}</span></li>)}</ul>
        ))}
      </div>
    </>
  );
}
