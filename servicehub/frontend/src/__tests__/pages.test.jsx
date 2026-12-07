import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MockAdapter from 'axios-mock-adapter';
import axios from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App.jsx';
import { AuthProvider } from '../context/AuthContext.jsx';
import { ToastProvider } from '../components/ui/Toast.jsx';
import { api, session } from '../services/api.js';
import { startOfDayISO, todayInput } from '../utils/format.js';

let mock;
let rawMock;
const admin = { id: 'u1', companyId: 'c1', name: 'Ana Admin', email: 'ana@x.com', role: 'ADMIN' };
const clientUser = { id: 'u2', companyId: 'c1', name: 'Caio Cliente', email: 'caio@x.com', role: 'CLIENT' };
const proUser = { id: 'u3', companyId: 'c1', name: 'Paula Pro', email: 'paula@x.com', role: 'PROFESSIONAL' };

const page = (data, total = data.length, pageNum = 1, pageSize = 20) => ({ data, page: pageNum, pageSize, total });

function renderApp(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider><ToastProvider><App /></ToastProvider></AuthProvider>
    </MemoryRouter>
  );
}
const loggedAs = (user) => {
  session.set({ accessToken: 'tok', refreshToken: 'r'.repeat(30) });
  mock.onGet('/auth/me').reply(200, { user });
  mock.onGet('/notifications/unread-count').reply(200, { unread: 0 });
};
const lastParams = (url) => mock.history.get.filter((r) => r.url === url).at(-1)?.params;

beforeEach(() => { mock = new MockAdapter(api); rawMock = new MockAdapter(axios); });
afterEach(() => { mock.restore(); rawMock.restore(); vi.restoreAllMocks(); });

describe('Clientes (CRM)', () => {
  const rows = [
    { id: 'c1', name: 'Ana Lima', email: 'ana@lima.com', phone: '41999990000', active: true, createdAt: '2026-11-01T10:00:00Z', appointmentsCount: 5, completedCount: 4, lastAppointmentAt: '2026-12-01T13:00:00Z', nextAppointmentAt: null },
    { id: 'c2', name: 'Bruno Costa', email: null, phone: null, active: false, createdAt: '2026-10-01T10:00:00Z', appointmentsCount: 0, completedCount: 0, lastAppointmentAt: null, nextAppointmentAt: null },
  ];
  const summary = { total: 3, active: 2, inactive: 1, newClients: 1, withAppointments: 2, withoutAppointments: 1, attendedInPeriod: 1 };

  it('mostra os indicadores e a tabela com os números reais da API', async () => {
    loggedAs(admin);
    mock.onGet('/clients/summary').reply(200, summary);
    mock.onGet('/clients').reply(200, page(rows, 2, 1, 15));
    renderApp('/clientes');

    expect(await screen.findByText('Total de clientes')).toBeInTheDocument();
    const kpis = within(screen.getByText('Total de clientes').closest('.kpi'));
    expect(kpis.getByText('3')).toBeInTheDocument();
    expect(await screen.findByText('Ana Lima')).toBeInTheDocument();
    const row = screen.getByText('Ana Lima').closest('tr');
    expect(within(row).getByText('4')).toBeInTheDocument(); // atendimentos concluídos
    expect(within(row).getByText('Ativo')).toBeInTheDocument();
    expect(within(screen.getByText('Bruno Costa').closest('tr')).getByText('Inativo')).toBeInTheDocument();
  });

  it('busca (com atraso) e filtros viram parâmetros da API; sem resultado mostra estado vazio', async () => {
    loggedAs(admin);
    mock.onGet('/clients/summary').reply(200, summary);
    mock.onGet('/clients').reply((c) => [200, c.params.search === 'zzz' ? page([], 0) : page(rows, 2)]);
    const user = userEvent.setup();
    renderApp('/clientes');
    await screen.findByText('Ana Lima');

    await user.type(screen.getByLabelText('Buscar clientes'), 'zzz');
    await waitFor(() => expect(lastParams('/clients')?.search).toBe('zzz'));
    expect(await screen.findByText('Nenhum cliente encontrado')).toBeInTheDocument();

    await user.clear(screen.getByLabelText('Buscar clientes'));
    await waitFor(() => expect(lastParams('/clients')?.search).toBeUndefined());
    await screen.findByText('Ana Lima');
    const selects = screen.getAllByRole('combobox');
    await user.selectOptions(selects[1], 'false'); // "Nunca agendaram"
    await waitFor(() => expect(lastParams('/clients')?.hasAppointments).toBe('false'));
    await user.selectOptions(selects[0], 'true');
    await waitFor(() => expect(lastParams('/clients')?.active).toBe('true'));
    expect(lastParams('/clients')?.page).toBe(1);
  });

  it('detalhe do cliente carrega histórico e pagamentos reais; desativar pede confirmação e chama a API', async () => {
    loggedAs(admin);
    mock.onGet('/clients/summary').reply(200, summary);
    mock.onGet('/clients').reply(200, page(rows, 2));
    mock.onGet('/appointments').reply(200, page([{ id: 'a1', startsAt: '2026-12-01T13:00:00Z', status: 'COMPLETED', price: '50.00', service: { name: 'Corte' }, professional: { name: 'Paula' } }]));
    mock.onGet('/payments').reply(200, page([{ id: 'p1', status: 'PENDING', amountDue: '50.00', paidAmount: '0.00', outstanding: '50.00', appointment: { startsAt: '2026-12-01T13:00:00Z' } }]));
    mock.onPatch('/clients/c1').reply(200, { client: rows[0] });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const user = userEvent.setup();
    renderApp('/clientes');

    await user.click(await screen.findByRole('button', { name: 'Ver Ana Lima' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Corte')).toBeInTheDocument();
    expect(lastParams('/appointments')).toMatchObject({ clientId: 'c1' });
    expect(lastParams('/payments')).toMatchObject({ clientId: 'c1' });
    expect(within(dialog).getByRole('link', { name: /Novo agendamento/ })).toHaveAttribute('href', '/agendamentos/novo?clientId=c1');
    await user.click(within(dialog).getByRole('button', { name: 'Fechar' }));

    await user.click(screen.getAllByRole('button', { name: 'Desativar' })[0]);
    await waitFor(() => expect(mock.history.patch).toHaveLength(1));
    expect(JSON.parse(mock.history.patch[0].data)).toEqual({ active: false });
  });
});

describe('Profissionais (cards)', () => {
  const pros = [
    { id: 'p1', name: 'Paula Souza', email: 'paula@x.com', specialty: 'Barbeiro', active: true },
    { id: 'p2', name: 'Rui Alves', email: 'rui@x.com', specialty: null, active: false },
  ];
  const metrics = [
    { professionalId: 'p1', total: 15, completed: 8, noShow: 2, cancelled: 5, attendanceRate: 80, completedValue: '400.60', today: { total: 5, completed: 2 } },
    { professionalId: 'p2', total: 0, completed: 0, noShow: 0, cancelled: 0, attendanceRate: null, completedValue: '0.00', today: { total: 0, completed: 0 } },
  ];

  it('cada card junta o cadastro e os números do período; sem dados mostra "sem dados"', async () => {
    loggedAs(admin);
    mock.onGet('/professionals').reply(200, page(pros, 2, 1, 12));
    mock.onGet('/professionals/specialties').reply(200, { data: ['Barbeiro'] });
    mock.onGet('/professionals/summary').reply(200, { period: {}, data: metrics });
    renderApp('/profissionais');

    const card = (await screen.findByText('Paula Souza')).closest('article');
    expect(within(card).getByText('Barbeiro')).toBeInTheDocument();
    expect(within(card).getByText('15')).toBeInTheDocument();
    expect(within(card).getByText(/80%/)).toBeInTheDocument();
    expect(within(card).getByText(/400,60/)).toBeInTheDocument();
    expect(within(card).getByText('2 de 5 concluídos')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: /Ver/ })).toHaveAttribute('href', '/profissionais/p1');

    const other = screen.getByText('Rui Alves').closest('article');
    expect(within(other).getByText('Sem especialidade')).toBeInTheDocument();
    expect(within(other).getByText('sem dados')).toBeInTheDocument();
    expect(within(other).getByText('Inativo')).toBeInTheDocument();
    expect(within(other).getByRole('button', { name: 'Reativar' })).toBeInTheDocument();
  });

  it('filtra por especialidade e troca o período dos indicadores', async () => {
    loggedAs(admin);
    mock.onGet('/professionals').reply(200, page(pros, 2, 1, 12));
    mock.onGet('/professionals/specialties').reply(200, { data: ['Barbeiro', 'Manicure'] });
    mock.onGet('/professionals/summary').reply(200, { period: {}, data: metrics });
    const user = userEvent.setup();
    renderApp('/profissionais');
    await screen.findByText('Paula Souza');

    await user.selectOptions(screen.getAllByRole('combobox')[0], 'Manicure');
    await waitFor(() => expect(lastParams('/professionals')?.specialty).toBe('Manicure'));

    const before = mock.history.get.filter((r) => r.url === '/professionals/summary').length;
    await user.click(screen.getByRole('button', { name: '7 dias' }));
    await waitFor(() => expect(mock.history.get.filter((r) => r.url === '/professionals/summary').length).toBeGreaterThan(before));
  });

  it('cliente vê só nome e especialidade, sem números e sem chamar o resumo (que é só do administrador)', async () => {
    loggedAs(clientUser);
    mock.onGet('/professionals').reply(200, page([{ id: 'p1', name: 'Paula Souza', specialty: 'Barbeiro' }], 1, 1, 12));
    mock.onGet('/professionals/specialties').reply(200, { data: ['Barbeiro'] });
    renderApp('/profissionais');
    const card = (await screen.findByText('Paula Souza')).closest('article');
    expect(within(card).queryByText('Agendamentos')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Novo profissional' })).not.toBeInTheDocument();
    expect(mock.history.get.some((r) => r.url === '/professionals/summary')).toBe(false);
  });
});

describe('Financeiro (dashboard)', () => {
  const curFrom = () => startOfDayISO(todayInput(-29));
  const summaryOf = (o) => ({ period: {}, receipts: o.revenue, refunds: '0.00', revenue: o.revenue, expenses: o.expenses, estimatedProfit: o.profit, receivable: o.receivable ?? '0.00', byMethod: o.byMethod || [], expensesByCategory: o.cats || [] });

  it('mostra os cards com a variação sobre o período anterior (só quando existe base de comparação)', async () => {
    loggedAs(admin);
    mock.onGet('/finance/summary').reply((c) => [200, c.params.from === curFrom()
      ? summaryOf({ revenue: '1000.00', expenses: '400.00', profit: '600.00', receivable: '120.00', byMethod: [{ method: 'PIX', received: '1000.00', refunded: '0.00', net: '1000.00' }], cats: [{ category: 'Aluguel', total: '400.00' }] })
      : summaryOf({ revenue: '800.00', expenses: '500.00', profit: '300.00' })]);
    mock.onGet('/finance/timeseries').reply(200, { granularity: 'day', points: [{ date: '2026-12-01', received: '1000.00', refunded: '0.00', revenue: '1000.00', expenses: '400.00', profit: '600.00' }] });
    renderApp('/financeiro');

    const revenue = (await screen.findByText('Receita líquida')).closest('.kpi');
    expect(within(revenue).getByText(/1\.000,00/)).toBeInTheDocument();
    expect(within(revenue).getByText('25%')).toBeInTheDocument(); // (1000-800)/800
    const expenses = screen.getByText('Despesas', { selector: '.kpi-label' }).closest('.kpi');
    expect(within(expenses).getByText('20%')).toBeInTheDocument(); // (400-500)/500 em módulo
    expect(within(screen.getByText('A receber').closest('.kpi')).getByText(/120,00/)).toBeInTheDocument();
    expect(screen.getByText('Despesas por categoria')).toBeInTheDocument();
    expect(await screen.findByText('Aluguel')).toBeInTheDocument(); // legenda da rosca
  });

  it('sem movimentações: estado vazio bem apresentado, sem inventar números ou comparação', async () => {
    loggedAs(admin);
    const zero = summaryOf({ revenue: '0.00', expenses: '0.00', profit: '0.00' });
    mock.onGet('/finance/summary').reply(200, zero);
    mock.onGet('/finance/timeseries').reply(200, { granularity: 'day', points: [{ date: '2026-12-01', received: '0.00', refunded: '0.00', revenue: '0.00', expenses: '0.00', profit: '0.00' }] });
    renderApp('/financeiro');

    expect((await screen.findAllByText('Sem movimentações neste período')).length).toBeGreaterThan(0);
    expect(screen.getByText(/A comparação com o período anterior aparece quando houver movimentações nele/)).toBeInTheDocument();
    expect(screen.queryByText(/^\d+(,\d)?%$/)).not.toBeInTheDocument();
  });

  it('troca de período refaz as consultas; período maior que 366 dias é barrado antes de chamar a API', async () => {
    loggedAs(admin);
    mock.onGet('/finance/summary').reply(200, summaryOf({ revenue: '0.00', expenses: '0.00', profit: '0.00' }));
    mock.onGet('/finance/timeseries').reply(200, { granularity: 'day', points: [] });
    const user = userEvent.setup();
    renderApp('/financeiro');
    await screen.findByText('Receita líquida');

    await user.click(screen.getByRole('button', { name: 'Ano atual' }));
    const yearStart = startOfDayISO(`${new Date().getFullYear()}-01-01`);
    await waitFor(() => expect(mock.history.get.some((r) => r.url === '/finance/summary' && r.params.from === yearStart)).toBe(true));
    expect(lastParams('/finance/timeseries')?.granularity).toMatch(/day|month/);

    await user.click(screen.getByRole('button', { name: 'Personalizado' }));
    const calls = mock.history.get.filter((r) => r.url === '/finance/summary').length;
    const from = screen.getAllByLabelText('De')[0];
    fireEvent.change(from, { target: { value: '2020-01-01' } }); // campo de data: o jsdom não digita datas
    expect(await screen.findByText(/no máximo 366 dias/)).toBeInTheDocument();
    expect(mock.history.get.filter((r) => r.url === '/finance/summary').length).toBe(calls);
  });

  it('movimentações: usa o histórico unificado da API e filtra por tipo', async () => {
    loggedAs(admin);
    mock.onGet('/finance/summary').reply(200, summaryOf({ revenue: '0.00', expenses: '0.00', profit: '0.00' }));
    mock.onGet('/finance/timeseries').reply(200, { granularity: 'day', points: [] });
    mock.onGet('/finance/movements').reply(200, page([
      { id: 'entry-1', kind: 'RECEIPT', direction: 'IN', date: '2026-12-02T12:00:00Z', description: 'Corte — Caio', category: null, method: 'PIX', amount: '50.00', note: null },
      { id: 'expense-1', kind: 'EXPENSE', direction: 'OUT', date: '2026-12-01T12:00:00Z', description: 'Aluguel de dezembro', category: 'Fixas', method: null, amount: '300.00', note: null },
    ], 2));
    const user = userEvent.setup();
    renderApp('/financeiro');
    await user.click(await screen.findByRole('tab', { name: 'Movimentações' }));

    expect(await screen.findByText('Corte — Caio')).toBeInTheDocument();
    expect(screen.getByText(/\+ R\$\s50,00/)).toBeInTheDocument();
    expect(screen.getByText(/− R\$\s300,00/)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Tipo'), 'expenses');
    await waitFor(() => expect(lastParams('/finance/movements')?.kind).toBe('expenses'));
  });

  it('exportar CSV baixa pelo endpoint de relatórios com o período escolhido', async () => {
    loggedAs(admin);
    mock.onGet('/finance/summary').reply(200, summaryOf({ revenue: '0.00', expenses: '0.00', profit: '0.00' }));
    mock.onGet('/finance/timeseries').reply(200, { granularity: 'day', points: [] });
    mock.onGet('/reports/expenses').reply(200, new Blob(['a;b']));
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {}); // o jsdom não sabe "baixar" arquivos
    const user = userEvent.setup();
    renderApp('/financeiro');
    await user.click(await screen.findByRole('button', { name: 'Despesas (CSV)' }));
    await waitFor(() => expect(lastParams('/reports/expenses')).toMatchObject({ format: 'csv', from: curFrom() }));
    expect(URL.createObjectURL).toHaveBeenCalled();
  });

  it('cliente não acessa o financeiro', async () => {
    loggedAs(clientUser);
    mock.onGet('/appointments').reply(200, page([]));
    renderApp('/financeiro');
    expect(await screen.findByText('Acesso negado')).toBeInTheDocument();
  });
});

describe('Agenda', () => {
  const now = new Date();
  const at = (h, m = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m).toISOString();
  const todayKey = todayInput();
  const events = [
    { id: 'a1', startsAt: at(10), endsAt: at(10, 30), status: 'CONFIRMED', price: '50.00', service: { id: 's1', name: 'Corte' }, client: { id: 'c1', name: 'Caio Cliente' }, professional: { id: 'p1', name: 'Paula Souza' } },
    { id: 'a2', startsAt: at(10, 15), endsAt: at(10, 45), status: 'SCHEDULED', price: '30.00', service: { id: 's2', name: 'Barba' }, client: { id: 'c2', name: 'Davi Dias' }, professional: { id: 'p2', name: 'Rui Alves' } },
    { id: 'a3', startsAt: at(15), endsAt: at(15, 30), status: 'CANCELLED', price: '50.00', service: { id: 's1', name: 'Corte' }, client: { id: 'c3', name: 'Eva Cancelada' }, professional: { id: 'p1', name: 'Paula Souza' } },
  ];
  const workingDays = [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, start: '09:00', end: '18:00', breakStart: '12:00', breakEnd: '13:00' }));

  function mockAdminAgenda() {
    loggedAs(admin);
    mock.onGet('/professionals').reply(200, page([{ id: 'p1', name: 'Paula Souza' }, { id: 'p2', name: 'Rui Alves' }], 2, 1, 100));
    mock.onGet('/services').reply(200, page([{ id: 's1', name: 'Corte' }, { id: 's2', name: 'Barba' }], 2));
    mock.onGet('/professionals/p1/services').reply(200, { data: [{ id: 's1', name: 'Corte', price: '50.00', durationMinutes: 30 }] });
    mock.onGet('/professionals/p1/working-hours').reply(200, { days: workingDays });
    mock.onGet('/professionals/p1/blocked-times').reply(200, { data: [] });
    mock.onGet('/appointments').reply(200, page(events, 3, 1, 200));
    mock.onGet('/appointments/a1').reply(200, { ...events[0], serviceId: 's1', professionalId: 'p1', durationMinutes: 30, history: [] });
    mock.onGet('/availability').reply((c) => [200, {
      date: c.params.date, timezone: 'America/Sao_Paulo', durationMinutes: 30,
      slots: c.params.date === todayKey ? [{ time: '15:00', startsAt: at(15), endsAt: at(15, 30) }, { time: '16:00', startsAt: at(16), endsAt: at(16, 30) }] : [],
    }]);
    mock.onGet('/clients').reply(200, page([{ id: 'c1', name: 'Caio Cliente', phone: null }]));
  }

  it('semana: mostra os agendamentos reais com cores por status, esconde cancelados até pedir e carrega a semana inteira', async () => {
    mockAdminAgenda();
    const user = userEvent.setup();
    renderApp('/agenda');

    expect(await screen.findByText('Caio Cliente', { selector: 'b' })).toBeInTheDocument();
    expect(screen.getByText('Davi Dias', { selector: 'b' })).toBeInTheDocument();
    expect(screen.queryByText('Eva Cancelada', { selector: 'b' })).not.toBeInTheDocument();
    expect(screen.getByText('Caio Cliente', { selector: 'b' }).closest('button')).toHaveClass('ev-CONFIRMED');

    const p = lastParams('/appointments');
    expect(new Date(p.to) - new Date(p.from)).toBe(7 * 86400000); // uma semana
    expect(p.pageSize).toBe(200);

    await user.click(screen.getByLabelText('Mostrar cancelados'));
    expect(await screen.findByText('Eva Cancelada', { selector: 'b' })).toBeInTheDocument();
  });

  it('filtros por profissional e serviço vão para a API; escolher profissional mostra expediente e serviços dele', async () => {
    mockAdminAgenda();
    const user = userEvent.setup();
    renderApp('/agenda');
    await screen.findByText('Caio Cliente', { selector: 'b' });

    const [professional, service] = screen.getAllByRole('combobox');
    await user.selectOptions(professional, 'p1');
    await waitFor(() => expect(lastParams('/appointments')?.professionalId).toBe('p1'));
    expect(await screen.findByText(/Fora do expediente/)).toBeInTheDocument();
    expect(mock.history.get.some((r) => r.url === '/professionals/p1/working-hours')).toBe(true);

    await waitFor(() => expect(within(screen.getAllByRole('combobox')[1]).getByRole('option', { name: 'Corte' })).toBeInTheDocument());
    await user.selectOptions(service, 's1');
    await waitFor(() => expect(lastParams('/appointments')?.serviceId).toBe('s1'));
  });

  it('com profissional e serviço: horários livres reais aparecem; clicar abre o agendamento e envia o POST correto', async () => {
    mockAdminAgenda();
    mock.onPost('/appointments').reply(201, { appointment: { id: 'new' } });
    const user = userEvent.setup();
    renderApp('/agenda');
    await screen.findByText('Caio Cliente', { selector: 'b' });

    await user.selectOptions(screen.getAllByRole('combobox')[0], 'p1');
    await waitFor(() => expect(within(screen.getAllByRole('combobox')[1]).getByRole('option', { name: 'Corte' })).toBeInTheDocument());
    await user.selectOptions(screen.getAllByRole('combobox')[1], 's1');
    expect(lastParams('/availability')).toMatchObject({ serviceId: 's1', professionalId: 'p1' });

    await user.click(await screen.findByRole('button', { name: 'Horário livre às 15:00' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/Horário disponível para Corte/)).toBeInTheDocument();
    await user.selectOptions(within(dialog).getAllByRole('combobox')[0], 'c1');
    await user.click(within(dialog).getByRole('button', { name: 'Confirmar agendamento' }));

    await waitFor(() => expect(mock.history.post).toHaveLength(1));
    expect(JSON.parse(mock.history.post[0].data)).toEqual({ serviceId: 's1', professionalId: 'p1', startsAt: at(15), clientId: 'c1' });
  });

  it('clicar em um agendamento abre os detalhes (com as ações permitidas)', async () => {
    mockAdminAgenda();
    const user = userEvent.setup();
    renderApp('/agenda');
    await user.click((await screen.findByText('Caio Cliente', { selector: 'b' })).closest('button'));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('Detalhes do agendamento')).toBeInTheDocument();
    expect(await within(dialog).findByRole('button', { name: 'Iniciar atendimento' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancelar agendamento' })).toBeInTheDocument();
  });

  it('visão mensal e diária: navegação entre períodos recarrega os dados do intervalo certo', async () => {
    mockAdminAgenda();
    const user = userEvent.setup();
    renderApp('/agenda');
    await screen.findByText('Caio Cliente', { selector: 'b' });

    await user.click(screen.getByRole('button', { name: 'Mês' }));
    await waitFor(() => {
      const p = lastParams('/appointments');
      expect(Math.round((new Date(p.to) - new Date(p.from)) / 86400000)).toBe(42); // 6 semanas
    });
    expect((await screen.findAllByText(/Caio Cliente/)).length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: 'Dia' }));
    await waitFor(() => expect(Math.round((new Date(lastParams('/appointments').to) - new Date(lastParams('/appointments').from)) / 86400000)).toBe(1));
    const before = lastParams('/appointments').from;
    await user.click(screen.getByRole('button', { name: 'Próximo' }));
    await waitFor(() => expect(lastParams('/appointments').from).not.toBe(before));
  });

  it('profissional vê só a própria agenda: sem filtro de profissional e sem criar agendamento', async () => {
    loggedAs(proUser);
    mock.onGet('/professionals/me').reply(200, { professional: { id: 'p1', name: 'Paula Souza' } });
    mock.onGet('/professionals/p1/services').reply(200, { data: [] });
    mock.onGet('/professionals/p1/working-hours').reply(200, { days: workingDays });
    mock.onGet('/professionals/p1/blocked-times').reply(200, { data: [] });
    mock.onGet('/appointments').reply(200, page([events[0]], 1, 1, 200));
    renderApp('/agenda');

    expect(await screen.findByText('Caio Cliente', { selector: 'b' })).toBeInTheDocument();
    expect(screen.queryByText('Profissional', { selector: '.field > span' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Novo agendamento/ })).not.toBeInTheDocument();
    expect(mock.history.get.some((r) => r.url === '/availability')).toBe(false);
  });

  it('cliente consegue abrir a agenda, mas não consulta expediente (o backend só permite ao administrador e ao profissional)', async () => {
    loggedAs(clientUser);
    mock.onGet('/professionals').reply(200, page([{ id: 'p1', name: 'Paula Souza' }], 1, 1, 100));
    mock.onGet('/services').reply(200, page([]));
    mock.onGet('/professionals/p1/services').reply(200, { data: [] });
    mock.onGet('/appointments').reply(200, page([], 0, 1, 200));
    const user = userEvent.setup();
    renderApp('/agenda');
    await user.selectOptions((await screen.findAllByRole('combobox'))[0], 'p1');
    await waitFor(() => expect(lastParams('/appointments')?.professionalId).toBe('p1'));
    expect(mock.history.get.some((r) => r.url.includes('working-hours'))).toBe(false);
  });
});
