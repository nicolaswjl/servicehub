# Etapa 6: agendamentos

## Modelo de dados

- **WorkingHours**: expediente semanal do profissional. Um registro por dia da semana (`weekday`: 0 = domingo ... 6 = sábado), com início, fim e intervalo opcional. Os horários ficam em **minutos desde 00:00 no fuso da empresa** (09:00 = 540).
- **BlockedTime**: períodos em que o profissional não atende (folga, férias, consulta). Guardados em UTC.
- **Appointment**: `startsAt`/`endsAt` em UTC, `status`, `price` e `durationMinutes` (uma "foto" do serviço no momento da reserva), `notes`, `cancelReason`.
- **AppointmentHistory**: uma linha para cada mudança (CREATED, CONFIRMED, RESCHEDULED, CANCELLED), com quem fez, status anterior/novo e detalhes. Somente inserção.
- **Company** ganhou `cancellationHoursBefore` (padrão 2): antecedência mínima para o **cliente** cancelar ou remarcar.
- Status existentes: `SCHEDULED`, `CONFIRMED`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED`, `NO_SHOW`. Nesta etapa só são usados os três primeiros e `CANCELLED`; iniciar, concluir e marcar falta são da Etapa 7.

## Fuso horário

O banco guarda UTC. O expediente é horário local da empresa (`company.timezone`, padrão `America/Sao_Paulo`). O módulo `utils/timezone.js` converte usando só o `Intl` do Node. Datas enviadas à API precisam ser ISO **com fuso** (`2026-12-01T12:00:00Z` ou `...-03:00`); texto sem fuso é recusado. Em URLs, o `+` de um fuso positivo deve ser escrito `%2B`.

## Endpoints

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/availability?serviceId&professionalId&date=AAAA-MM-DD` | logado | Horários livres do dia |
| POST | `/appointments` | ADMIN, CLIENT | Cria. Cliente agenda para si; administrador informa `clientId` |
| GET | `/appointments` | logado | `page`, `pageSize` (até 200), `from`, `to`, `status`, `professionalId`, `clientId`, `serviceId`, `order`. Alimenta a visão de calendário |
| GET | `/appointments/:id` | logado | Detalhe com histórico |
| POST | `/appointments/:id/confirm` | ADMIN, PROFESSIONAL | Agendado -> Confirmado |
| POST | `/appointments/:id/cancel` | todos | `reason` opcional |
| POST | `/appointments/:id/reschedule` | ADMIN, CLIENT | `startsAt` e, opcionalmente, `professionalId` |
| GET/PUT | `/professionals/:id/working-hours` | GET: ADMIN e o próprio profissional. PUT: ADMIN | Expediente (o PUT substitui a semana inteira) |
| GET/POST | `/professionals/:id/blocked-times` | GET: ADMIN e o próprio profissional. POST: ADMIN | Bloqueios |
| DELETE | `/professionals/:id/blocked-times/:blockId` | ADMIN | Remove bloqueio |
| GET/PATCH | `/company` | ADMIN | `name`, `timezone`, `cancellationHoursBefore` (0 a 720) |

## Regras de negócio

1. **Disponibilidade** = expediente − intervalo − bloqueios − agendamentos que ocupam horário − horários passados. Os inícios são oferecidos de 15 em 15 minutos e o atendimento precisa caber inteiro dentro de uma janela do dia.
2. **Para reservar**, o servidor valida (nesta ordem): não é passado nem distante demais (máx. 365 dias); serviço e profissional da empresa, ativos, e o profissional executa o serviço; o horário é exatamente um dos oferecidos (expediente, almoço, alinhamento, duração); não cai em bloqueio (409); não conflita com outro agendamento (409).
3. **Ocupam horário**: Agendado, Confirmado, Em andamento e Concluído. **Cancelado e Não compareceu liberam.** Encostar (um termina às 10:30, outro começa às 10:30) é permitido.
4. **Preço e duração** ficam gravados no agendamento. Mudar o serviço depois não altera o que já foi reservado.
5. **Cliente** só cancela/remarca com a antecedência definida pela empresa. **Administrador** sempre pode; **profissional** pode cancelar (e confirmar) apenas os próprios.
6. **Remarcar** mantém preço e duração, exige novo horário válido (ou outro profissional que execute o serviço) e **volta o status para Agendado** (precisa ser confirmado de novo).
7. **Bloquear horário** com agendamentos vivos no período é recusado (409): primeiro remarque ou cancele.
8. Cliente e profissional só enxergam os próprios agendamentos; os filtros `clientId`/`professionalId` não furam essa restrição.

## Controle de concorrência (dois níveis)

1. **No código:** criar e remarcar rodam em **transação**. Dentro dela, o profissional é travado com `SELECT ... FOR UPDATE` (e, na remarcação, o agendamento também, nessa ordem, para evitar impasse). Quem chega depois espera, e quando continua já enxerga a reserva da primeira requisição, então recebe 409.
2. **No banco:** a restrição de exclusão `appointment_no_overlap` (PostgreSQL, `btree_gist`) recusa dois agendamentos vivos do mesmo profissional com períodos sobrepostos, mesmo que um bug ou acesso direto tente gravar. O Prisma não sabe descrever esse tipo de restrição, então ela é aplicada **à mão** na migration (passos no README e em `prisma/manual/appointment_no_overlap.sql`).

## Pendências e limitações conhecidas

- **Desativar serviço ou profissional não cancela agendamentos futuros dele.** Mudei de ideia em relação ao que escrevi na Etapa 5: cancelar automaticamente seria uma ação destrutiva sobre dados de clientes. Os agendamentos existentes continuam válidos, e o administrador decide caso a caso (remarcar ou cancelar). Podemos revisar isso depois, por exemplo com um aviso na resposta da desativação.
- Alterar o expediente ou o fuso **não** remarca agendamentos já existentes.
- A visão de calendário no front-end ainda não existe; a API já entrega os dados (`GET /appointments?from&to`).
- Notificações (novo agendamento, confirmação, cancelamento) entram na Etapa 10.
- Mudança de horário de verão: tratada de forma genérica pelo `Intl`, mas só testada com America/New_York em verificações pontuais. O Brasil não usa horário de verão atualmente.
