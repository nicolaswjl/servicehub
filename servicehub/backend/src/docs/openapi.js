// Documentação da API no formato OpenAPI 3 (a base do Swagger).
// Para manter simples, as rotas ficam numa tabela compacta e o documento é montado a partir dela.
// Cada linha: [método, caminho, tag, quem pode (ou 'public'), resumo]
const ROUTES = [
  ['get', '/health', 'Saúde', 'public', 'API está de pé'],
  ['get', '/health/db', 'Saúde', 'public', 'API e banco de dados estão de pé'],

  ['post', '/auth/register-company', 'Autenticação', 'public', 'Cria uma empresa e o primeiro administrador'],
  ['post', '/auth/register', 'Autenticação', 'public', 'Cadastro público de cliente em uma empresa'],
  ['post', '/auth/login', 'Autenticação', 'public', 'Login (devolve access token e refresh token)'],
  ['post', '/auth/refresh', 'Autenticação', 'public', 'Troca o refresh token por um novo par de tokens'],
  ['post', '/auth/logout', 'Autenticação', 'public', 'Encerra a sessão (invalida o refresh token)'],
  ['post', '/auth/change-password', 'Autenticação', 'any', 'Troca a própria senha (exige a senha atual; encerra as outras sessões)'],
  ['get', '/auth/me', 'Autenticação', 'any', 'Dados do usuário logado'],

  ['get', '/company', 'Empresa', 'ADMIN', 'Dados e configurações da empresa'],
  ['patch', '/company', 'Empresa', 'ADMIN', 'Atualiza nome, fuso horário e antecedência de cancelamento'],

  ['get', '/users', 'Usuários', 'ADMIN', 'Lista usuários'],
  ['post', '/users', 'Usuários', 'ADMIN', 'Cria usuário com um perfil'],
  ['get', '/users/{id}', 'Usuários', 'ADMIN', 'Detalha um usuário'],
  ['post', '/users/{id}/reset-password', 'Usuários', 'ADMIN', 'Define nova senha para outro usuário (encerra as sessões dele)'],
  ['patch', '/users/{id}', 'Usuários', 'ADMIN', 'Altera nome, perfil ou ativa/desativa'],

  ['get', '/clients/me', 'Clientes', 'CLIENT', 'Meu cadastro de cliente'],
  ['patch', '/clients/me', 'Clientes', 'CLIENT', 'Atualiza meu cadastro'],
  ['get', '/clients', 'Clientes', 'ADMIN', 'Lista clientes'],
  ['post', '/clients', 'Clientes', 'ADMIN', 'Cadastra cliente'],
  ['get', '/clients/{id}', 'Clientes', 'ADMIN', 'Detalha cliente'],
  ['patch', '/clients/{id}', 'Clientes', 'ADMIN', 'Atualiza cliente'],

  ['get', '/professionals/me', 'Profissionais', 'PROFESSIONAL', 'Meu cadastro de profissional'],
  ['get', '/professionals/me/services', 'Profissionais', 'PROFESSIONAL', 'Serviços que eu atendo'],
  ['get', '/professionals/me/indicators', 'Profissionais', 'PROFESSIONAL', 'Meus indicadores no período'],
  ['get', '/professionals', 'Profissionais', 'authenticated', 'Lista profissionais'],
  ['post', '/professionals', 'Profissionais', 'ADMIN', 'Cadastra profissional'],
  ['get', '/professionals/{id}', 'Profissionais', 'authenticated', 'Detalha profissional'],
  ['patch', '/professionals/{id}', 'Profissionais', 'ADMIN', 'Atualiza profissional'],
  ['get', '/professionals/{id}/services', 'Profissionais', 'authenticated', 'Serviços do profissional'],
  ['put', '/professionals/{id}/services', 'Profissionais', 'ADMIN', 'Define os serviços do profissional'],
  ['get', '/professionals/{id}/indicators', 'Profissionais', 'ADMIN, PROFESSIONAL (só os próprios)', 'Indicadores do profissional'],
  ['get', '/professionals/{id}/working-hours', 'Agenda', 'authenticated', 'Expediente semanal'],
  ['put', '/professionals/{id}/working-hours', 'Agenda', 'ADMIN', 'Define o expediente semanal'],
  ['get', '/professionals/{id}/blocked-times', 'Agenda', 'authenticated', 'Bloqueios de horário'],
  ['post', '/professionals/{id}/blocked-times', 'Agenda', 'ADMIN', 'Cria bloqueio de horário'],
  ['delete', '/professionals/{id}/blocked-times/{blockId}', 'Agenda', 'ADMIN', 'Remove bloqueio de horário'],

  ['get', '/service-categories', 'Serviços', 'authenticated', 'Lista categorias'],
  ['post', '/service-categories', 'Serviços', 'ADMIN', 'Cria categoria'],
  ['patch', '/service-categories/{id}', 'Serviços', 'ADMIN', 'Atualiza categoria'],
  ['get', '/services', 'Serviços', 'authenticated', 'Lista serviços'],
  ['post', '/services', 'Serviços', 'ADMIN', 'Cria serviço'],
  ['get', '/services/{id}', 'Serviços', 'authenticated', 'Detalha serviço'],
  ['patch', '/services/{id}', 'Serviços', 'ADMIN', 'Atualiza serviço'],
  ['put', '/services/{id}/professionals', 'Serviços', 'ADMIN', 'Define quais profissionais executam o serviço'],

  ['get', '/availability', 'Agendamentos', 'authenticated', 'Horários livres (serviceId, professionalId, date)'],
  ['get', '/appointments', 'Agendamentos', 'authenticated', 'Lista agendamentos (cada perfil vê o seu escopo)'],
  ['post', '/appointments', 'Agendamentos', 'ADMIN, CLIENT', 'Cria agendamento'],
  ['get', '/appointments/{id}', 'Agendamentos', 'authenticated', 'Detalha agendamento'],
  ['post', '/appointments/{id}/reschedule', 'Agendamentos', 'ADMIN, CLIENT', 'Remarca'],
  ['post', '/appointments/{id}/cancel', 'Agendamentos', 'authenticated', 'Cancela (cliente respeita a antecedência mínima)'],
  ['post', '/appointments/{id}/confirm', 'Atendimento', 'ADMIN, PROFESSIONAL', 'Confirma'],
  ['post', '/appointments/{id}/start', 'Atendimento', 'ADMIN, PROFESSIONAL', 'Inicia o atendimento'],
  ['post', '/appointments/{id}/complete', 'Atendimento', 'ADMIN, PROFESSIONAL', 'Conclui (gera a cobrança)'],
  ['post', '/appointments/{id}/no-show', 'Atendimento', 'ADMIN, PROFESSIONAL', 'Marca falta do cliente'],
  ['put', '/appointments/{id}/professional-notes', 'Atendimento', 'ADMIN, PROFESSIONAL', 'Observações internas (o cliente nunca vê)'],

  ['get', '/payments', 'Financeiro', 'ADMIN, CLIENT (só os seus)', 'Lista pagamentos'],
  ['post', '/payments', 'Financeiro', 'ADMIN', 'Cria cobrança de atendimento concluído sem cobrança'],
  ['get', '/payments/{id}', 'Financeiro', 'ADMIN, CLIENT (só os seus)', 'Detalha pagamento e lançamentos'],
  ['post', '/payments/{id}/entries', 'Financeiro', 'ADMIN', 'Registra recebimento ou estorno (use idempotencyKey)'],
  ['get', '/expenses', 'Financeiro', 'ADMIN', 'Lista despesas'],
  ['post', '/expenses', 'Financeiro', 'ADMIN', 'Cria despesa'],
  ['get', '/expenses/{id}', 'Financeiro', 'ADMIN', 'Detalha despesa'],
  ['patch', '/expenses/{id}', 'Financeiro', 'ADMIN', 'Edita despesa (valor anterior vai para a auditoria)'],
  ['post', '/expenses/{id}/void', 'Financeiro', 'ADMIN', 'Anula despesa (informe o motivo)'],
  ['get', '/finance/summary', 'Financeiro', 'ADMIN', 'Resumo financeiro do período (regime de caixa)'],
  ['get', '/finance/entries', 'Financeiro', 'ADMIN', 'Histórico de lançamentos'],

  ['get', '/notifications', 'Notificações', 'authenticated', 'Minhas notificações (?unread=true para só as não lidas)'],
  ['get', '/notifications/unread-count', 'Notificações', 'authenticated', 'Quantidade de notificações não lidas'],
  ['post', '/notifications/read-all', 'Notificações', 'authenticated', 'Marca todas as minhas notificações como lidas'],
  ['post', '/notifications/{id}/read', 'Notificações', 'authenticated', 'Marca uma notificação como lida'],
  ['get', '/audit-logs', 'Auditoria', 'ADMIN', 'Trilha de auditoria da empresa (filtros: action, entity, entityId, actorId, from, to)'],

  ['get', '/dashboard', 'Relatórios', 'ADMIN', 'Painel da empresa no período'],
  ['get', '/reports/appointments', 'Relatórios', 'ADMIN', 'Relatório de agendamentos (?format=csv)'],
  ['get', '/reports/payments', 'Relatórios', 'ADMIN', 'Relatório de pagamentos (?format=csv)'],
  ['get', '/reports/expenses', 'Relatórios', 'ADMIN', 'Relatório de despesas (?format=csv)'],
];

const WITH_BODY = new Set(['post', 'put', 'patch']);
const NO_BODY_POSTS = ['/confirm', '/start', '/no-show', '/read', '/read-all']; // ações sem corpo obrigatório

function buildPaths() {
  const paths = {};
  for (const [method, path, tag, who, summary] of ROUTES) {
    const params = [...path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }));
    const op = {
      tags: [tag],
      summary,
      description: `**Acesso:** ${who === 'public' ? 'público' : who === 'any' || who === 'authenticated' ? 'qualquer usuário logado' : who}.`,
      responses: { 200: { description: 'Sucesso' }, 400: { description: 'Dados inválidos' } },
    };
    if (who !== 'public') {
      op.security = [{ bearerAuth: [] }];
      op.responses[401] = { description: 'Não autenticado' };
      if (who !== 'any' && who !== 'authenticated') op.responses[403] = { description: 'Sem permissão' };
      op.responses[404] = { description: 'Não encontrado (inclui dados de outra empresa)' };
    }
    if (params.length) op.parameters = params;
    if (WITH_BODY.has(method) && !NO_BODY_POSTS.some((s) => path.endsWith(s))) {
      op.requestBody = { content: { 'application/json': { schema: { type: 'object' } } } };
    }
    (paths[path] ??= {})[method] = op;
  }
  return paths;
}

export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'ServiceHub API',
    version: '1.0.0',
    description:
      'Plataforma de gestão de serviços multiempresa. Faça login em `POST /auth/login`, copie o `accessToken` e clique em **Authorize**.\n\n' +
      'Valores em dinheiro são strings com 2 casas ("50.00"). Datas/horas em ISO com fuso (ex.: `2026-12-01T12:00:00Z`); em URLs, codifique `+` como `%2B`.',
  },
  servers: [{ url: '/' }],
  components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
  paths: buildPaths(),
};

export const ROUTE_COUNT = ROUTES.length;
