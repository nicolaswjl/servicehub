import { request, app, prisma, createCompanyWithAdmin, createClient, PASSWORD } from './helpers.js';
import { addDays, getZonedParts, timeToMinutes, toDateString, zonedTimeToUtc } from '../src/utils/timezone.js';

export const TZ = 'America/Sao_Paulo';
export const auth = (token) => ({ Authorization: `Bearer ${token}` });

// Uma data futura (no fuso da empresa) e um horário dessa data em formato ISO/UTC.
export const futureDate = (daysAhead = 7) => addDays(toDateString(getZonedParts(new Date(), TZ)), daysAhead);
export const at = (date, hhmm) => zonedTimeToUtc(date, timeToMinutes(hhmm), TZ).toISOString();

let counter = 0;
export const uniq = () => `${Date.now()}-${++counter}`;

// Empresa pronta para agendar: serviço "Corte" de 30 min (R$ 50), profissional que o executa,
// expediente de todos os dias das 09:00 às 18:00 com almoço, e um cliente com conta.
export async function setup() {
  const ctx = await createCompanyWithAdmin();
  const svc = await request(app).post('/services').set(auth(ctx.accessToken)).send({ name: 'Corte', price: 50, durationMinutes: 30 });
  const proEmail = `pro-${uniq()}@example.com`;
  const pro = await request(app).post('/professionals').set(auth(ctx.accessToken)).send({ name: 'Profissional Teste', email: proEmail, password: PASSWORD });
  const serviceId = svc.body.service.id;
  const professionalId = pro.body.professional.id;

  await request(app).put(`/professionals/${professionalId}/services`).set(auth(ctx.accessToken)).send({ serviceIds: [serviceId] });
  await request(app)
    .put(`/professionals/${professionalId}/working-hours`)
    .set(auth(ctx.accessToken))
    .send({ days: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '09:00', end: '18:00', breakStart: '12:00', breakEnd: '13:00' })) });

  const proLogin = await request(app).post('/auth/login').send({ companySlug: ctx.slug, email: proEmail, password: PASSWORD });
  const client = await createClient(ctx.slug);
  const clientRow = await prisma.client.findUnique({ where: { userId: client.user.id } });
  return { ...ctx, serviceId, professionalId, proEmail, proToken: proLogin.body.accessToken, client, clientId: clientRow.id };
}

export const book = (token, s, startsAt, extra = {}) =>
  request(app).post('/appointments').set(auth(token)).send({ serviceId: s.serviceId, professionalId: s.professionalId, startsAt, ...extra });

// Cria e confirma um agendamento pela API e devolve o id.
export async function bookAndConfirm(s, startsAt) {
  const created = await book(s.client.accessToken, s, startsAt);
  const id = created.body.appointment.id;
  await request(app).post(`/appointments/${id}/confirm`).set(auth(s.proToken));
  return id;
}

// Para testar o atendimento "agora", movemos o horário do agendamento direto no banco
// (a API nunca aceitaria um horário no passado ou fora do expediente).
export const shiftTo = (id, startOffsetMinutes, durationMinutes = 30) =>
  prisma.appointment.update({
    where: { id },
    data: {
      startsAt: new Date(Date.now() + startOffsetMinutes * 60000),
      endsAt: new Date(Date.now() + (startOffsetMinutes + durationMinutes) * 60000),
    },
  });

export { request, app, prisma, createClient, PASSWORD };
