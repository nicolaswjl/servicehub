import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import axios from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { api, session, setSessionExpiredHandler } from '../services/api.js';

let mock; // simula a API (cliente "api")
let rawMock; // simula chamadas feitas direto pelo axios (renovação de token)

const admin = { id: 'u1', companyId: 'c1', name: 'Ana Admin', email: 'ana@x.com', role: 'ADMIN' };
const client = { id: 'u2', companyId: 'c1', name: 'Caio Cliente', email: 'caio@x.com', role: 'CLIENT' };

const dashboard = {
  period: {},
  appointments: { total: 12, byStatus: { COMPLETED: 8, NO_SHOW: 1, CANCELLED: 3 }, attendanceRate: 89, cancellationRate: 25, noShowRate: 8, completedValue: '800.00' },
  newClients: 4,
  finance: { receipts: '700.00', refunds: '0.00', revenue: '700.00', expenses: '200.00', estimatedProfit: '500.00', receivable: '100.00' },
  topServices: [{ serviceId: 's1', name: 'Corte', completed: 5, value: '250.00' }],
  topProfessionals: [], revenueByDay: [], appointmentsByDay: [],
};

function renderApp(path = '/') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider><App /></AuthProvider>
    </MemoryRouter>
  );
}

const loggedAs = (user) => {
  session.set({ accessToken: 'tok', refreshToken: 'r'.repeat(30) });
  mock.onGet('/auth/me').reply(200, { user });
  mock.onGet('/notifications/unread-count').reply(200, { unread: 2 });
};

beforeEach(() => { mock = new MockAdapter(api); rawMock = new MockAdapter(axios); });
afterEach(() => { mock.restore(); rawMock.restore(); setSessionExpiredHandler(() => {}); });

describe('autenticação e rotas', () => {
  it('sem login, uma página protegida manda para o login', async () => {
    renderApp('/agendamentos');
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument();
  });

  it('login envia os dados certos, guarda os tokens e abre o painel do admin', async () => {
    mock.onPost('/auth/login').reply(200, { user: admin, accessToken: 'acc', refreshToken: 'ref'.repeat(10), expiresIn: '15m' });
    mock.onGet('/dashboard').reply(200, dashboard);
    mock.onGet('/notifications/unread-count').reply(200, { unread: 0 });
    const user = userEvent.setup();
    renderApp('/');

    await user.type(await screen.findByLabelText(/Identificador da empresa/), 'Minha-Empresa');
    await user.type(screen.getByLabelText('E-mail'), 'ana@x.com');
    await user.type(screen.getByLabelText('Senha'), 'senha1234');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('Painel da empresa')).toBeInTheDocument();
    expect(JSON.parse(mock.history.post[0].data)).toEqual({ companySlug: 'minha-empresa', email: 'ana@x.com', password: 'senha1234' });
    expect(session.get().accessToken).toBe('acc');
    expect(await screen.findByText('12')).toBeInTheDocument(); // total de agendamentos vindo da API
    expect(screen.getByText('Corte')).toBeInTheDocument();
  });

  it('login com senha errada mostra a mensagem da API e não entra', async () => {
    mock.onPost('/auth/login').reply(401, { message: 'E-mail ou senha inválidos' });
    const user = userEvent.setup();
    renderApp('/login');
    await user.type(await screen.findByLabelText(/Identificador da empresa/), 'empresa');
    await user.type(screen.getByLabelText('E-mail'), 'a@b.com');
    await user.type(screen.getByLabelText('Senha'), 'x');
    await user.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail ou senha inválidos');
    expect(session.get()).toBeNull();
  });

  it('cliente não vê o menu de administrador e recebe "acesso negado" ao forçar a URL', async () => {
    loggedAs(client);
    mock.onGet('/appointments').reply(200, { data: [], page: 1, pageSize: 20, total: 0 });
    renderApp('/financeiro');
    expect(await screen.findByText('Acesso negado')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Financeiro' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Meus pagamentos' })).toBeInTheDocument();
  });

  it('ao recarregar com token guardado, recupera o usuário pela API', async () => {
    loggedAs(admin);
    mock.onGet('/dashboard').reply(200, dashboard);
    renderApp('/');
    expect(await screen.findByText('Painel da empresa')).toBeInTheDocument();
    expect(screen.getAllByText('Ana Admin').length).toBeGreaterThan(0);
  });

  it('sair encerra a sessão e volta ao login', async () => {
    loggedAs(admin);
    mock.onGet('/dashboard').reply(200, dashboard);
    mock.onPost('/auth/logout').reply(204);
    const user = userEvent.setup();
    renderApp('/');
    await user.click(await screen.findByRole('button', { name: 'Sair' }));
    expect(await screen.findByRole('button', { name: 'Entrar' })).toBeInTheDocument();
    expect(session.get()).toBeNull();
    expect(JSON.parse(mock.history.post[0].data).refreshToken).toBe('r'.repeat(30));
  });
});

describe('renovação automática do token', () => {
  it('várias requisições com token vencido geram UMA só renovação (o backend revoga tudo se o token for reusado)', async () => {
    session.set({ accessToken: 'velho', refreshToken: 'r'.repeat(30) });
    mock.onGet('/a').reply((c) => (c.headers.Authorization === 'Bearer novo' ? [200, { ok: 'a' }] : [401]));
    mock.onGet('/b').reply((c) => (c.headers.Authorization === 'Bearer novo' ? [200, { ok: 'b' }] : [401]));
    rawMock.onPost(/\/auth\/refresh/).reply(() => new Promise((res) => setTimeout(() => res([200, { accessToken: 'novo', refreshToken: 'n'.repeat(30), user: admin }]), 30)));

    const [a, b] = await Promise.all([api.get('/a'), api.get('/b')]);
    expect(a.data.ok).toBe('a');
    expect(b.data.ok).toBe('b');
    expect(rawMock.history.post.length).toBe(1);
    expect(session.get()).toEqual({ accessToken: 'novo', refreshToken: 'n'.repeat(30) });
  });

  it('se a renovação falhar, limpa a sessão e avisa o app', async () => {
    session.set({ accessToken: 'velho', refreshToken: 'r'.repeat(30) });
    const expired = vi.fn();
    setSessionExpiredHandler(expired);
    mock.onGet('/a').reply(401);
    rawMock.onPost(/\/auth\/refresh/).reply(401, { message: 'Sessão inválida' });
    await expect(api.get('/a')).rejects.toBeTruthy();
    expect(session.get()).toBeNull();
    expect(expired).toHaveBeenCalled();
  });

  it('erro de login (401) não tenta renovar token', async () => {
    session.set({ accessToken: 'x', refreshToken: 'r'.repeat(30) });
    mock.onPost('/auth/login').reply(401, { message: 'E-mail ou senha inválidos' });
    await expect(api.post('/auth/login', {})).rejects.toBeTruthy();
    expect(rawMock.history.post.length).toBe(0);
  });
});

describe('agendamento pelo cliente', () => {
  it('escolhe profissional, serviço e horário e envia o POST correto (sem clientId)', async () => {
    loggedAs(client);
    const startsAt = '2026-12-10T13:00:00.000Z';
    mock.onGet('/professionals').reply(200, { data: [{ id: 'p1', name: 'Paula', specialty: 'Cabelo' }], page: 1, pageSize: 100, total: 1 });
    mock.onGet('/professionals/p1/services').reply(200, { data: [{ id: 's1', name: 'Corte', price: '50.00', durationMinutes: 30 }] });
    mock.onGet('/availability').reply(200, { date: '2026-12-10', timezone: 'America/Sao_Paulo', durationMinutes: 30, slots: [{ time: '10:00', startsAt, endsAt: '2026-12-10T13:30:00.000Z' }] });
    mock.onPost('/appointments').reply(201, { appointment: { id: 'a1' } });
    mock.onGet('/appointments').reply(200, { data: [], page: 1, pageSize: 20, total: 0 });

    const user = userEvent.setup();
    renderApp('/agendamentos/novo');

    await screen.findByRole('option', { name: /Paula/ });
    const selects = screen.getAllByRole('combobox');
    await user.selectOptions(selects[0], 'p1');
    await screen.findByRole('option', { name: /Corte/ });
    await user.selectOptions(screen.getAllByRole('combobox')[1], 's1');
    await user.click(await screen.findByRole('button', { name: '10:00' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar agendamento' }));

    await waitFor(() => expect(mock.history.post.length).toBe(1));
    expect(JSON.parse(mock.history.post[0].data)).toEqual({ serviceId: 's1', professionalId: 'p1', startsAt });
    expect(await screen.findByRole('heading', { name: 'Agendamentos' })).toBeInTheDocument(); // voltou para a lista
  });

  it('conflito de horário (409) aparece na tela', async () => {
    loggedAs(client);
    const startsAt = '2026-12-10T13:00:00.000Z';
    mock.onGet('/professionals').reply(200, { data: [{ id: 'p1', name: 'Paula' }], page: 1, pageSize: 100, total: 1 });
    mock.onGet('/professionals/p1/services').reply(200, { data: [{ id: 's1', name: 'Corte', price: '50.00', durationMinutes: 30 }] });
    mock.onGet('/availability').reply(200, { date: 'd', timezone: 'UTC', durationMinutes: 30, slots: [{ time: '10:00', startsAt, endsAt: startsAt }] });
    mock.onPost('/appointments').reply(409, { message: 'Este horário já está ocupado' });
    const user = userEvent.setup();
    renderApp('/agendamentos/novo');
    await screen.findByRole('option', { name: /Paula/ });
    await user.selectOptions(screen.getAllByRole('combobox')[0], 'p1');
    await screen.findByRole('option', { name: /Corte/ });
    await user.selectOptions(screen.getAllByRole('combobox')[1], 's1');
    await user.click(await screen.findByRole('button', { name: '10:00' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar agendamento' }));
    expect(await screen.findByText('Este horário já está ocupado')).toBeInTheDocument();
  });
});

describe('administração', () => {
  it('cadastro de cliente envia só os campos preenchidos e erros de validação aparecem por campo', async () => {
    loggedAs(admin);
    mock.onGet('/clients').reply(200, { data: [], page: 1, pageSize: 20, total: 0 });
    mock.onGet('/clients/summary').reply(200, { total: 0, active: 0, inactive: 0, newClients: 0, withAppointments: 0, withoutAppointments: 0, attendedInPeriod: 0 });
    mock.onPost('/clients').replyOnce(400, { message: 'Dados inválidos', errors: [{ campo: 'body.email', mensagem: 'E-mail inválido' }] })
      .onPost('/clients').reply(201, { client: { id: 'c9' } });
    const user = userEvent.setup();
    renderApp('/clientes');
    await user.click(await screen.findByRole('button', { name: 'Novo cliente' }));
    await user.type(screen.getByLabelText('Nome'), 'Maria Souza');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('E-mail inválido');
    expect(JSON.parse(mock.history.post[0].data)).toEqual({ name: 'Maria Souza' }); // sem e-mail/telefone vazios
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('serviço: preço digitado com vírgula vira número e é enviado ao backend', async () => {
    loggedAs(admin);
    mock.onGet('/service-categories').reply(200, { data: [] });
    mock.onGet('/services').reply(200, { data: [], page: 1, pageSize: 20, total: 0 });
    mock.onPost('/services').reply(201, { service: { id: 's1' } });
    const user = userEvent.setup();
    renderApp('/servicos');
    await user.click(await screen.findByRole('button', { name: 'Novo serviço' }));
    await user.type(screen.getByLabelText('Nome'), 'Corte');
    await user.type(screen.getByLabelText('Preço (R$)'), '49,90');
    await user.click(screen.getByRole('button', { name: 'Salvar' }));
    await waitFor(() => expect(mock.history.post.length).toBe(1));
    expect(JSON.parse(mock.history.post[0].data)).toEqual({ name: 'Corte', price: 49.9, durationMinutes: 30 });
  });

  it('pagamento: registra recebimento com chave de idempotência', async () => {
    loggedAs(admin);
    mock.onGet('/finance/summary').reply(200, { receipts: '0.00', refunds: '0.00', revenue: '0.00', expenses: '0.00', estimatedProfit: '0.00', receivable: '50.00', byMethod: [], expensesByCategory: [] });
    mock.onGet('/payments').reply(200, { data: [{ id: 'pay1', status: 'PENDING', amountDue: '50.00', paidAmount: '0.00', outstanding: '50.00', client: { name: 'Caio' }, appointment: { startsAt: '2026-12-01T12:00:00Z', service: { name: 'Corte' } } }], page: 1, pageSize: 20, total: 1 });
    mock.onGet('/payments/pay1').reply(200, { payment: { id: 'pay1', status: 'PENDING', amountDue: '50.00', paidAmount: '0.00', outstanding: '50.00', client: { name: 'Caio' }, appointment: { startsAt: '2026-12-01T12:00:00Z', service: { name: 'Corte' } }, entries: [] } });
    mock.onPost('/payments/pay1/entries').reply(201, { payment: {}, duplicate: false });
    const user = userEvent.setup();
    renderApp('/financeiro');
    await user.click(await screen.findByRole('button', { name: 'Pagamentos' }));
    await user.click(await screen.findByRole('button', { name: 'Abrir' }));
    await user.type(await screen.findByLabelText('Valor (R$)'), '50,00');
    await user.click(screen.getByRole('button', { name: 'Registrar' }));
    await waitFor(() => expect(mock.history.post.length).toBe(1));
    const body = JSON.parse(mock.history.post[0].data);
    expect(body).toMatchObject({ type: 'RECEIPT', amount: 50, method: 'PIX' });
    expect(body.idempotencyKey).toMatch(/^[A-Za-z0-9_-]{8,100}$/);
  });
});
