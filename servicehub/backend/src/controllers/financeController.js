import * as paymentService from '../services/paymentService.js';
import * as financeService from '../services/financeService.js';
import * as expenseService from '../services/expenseService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// ----- Pagamentos -----
export const listPayments = asyncHandler(async (req, res) => {
  res.json(await paymentService.list(req.user, req.query));
});

export const getPayment = asyncHandler(async (req, res) => {
  res.json({ payment: await paymentService.getById(req.user, req.params.id) });
});

export const createPayment = asyncHandler(async (req, res) => {
  res.status(201).json({ payment: await paymentService.createForAppointment(req.user, req.body) });
});

// 201 = lançamento novo; 200 = repetição da mesma requisição (mesma idempotencyKey), nada foi lançado de novo.
export const registerEntry = asyncHandler(async (req, res) => {
  const { payment, duplicate } = await paymentService.registerEntry(req.user, req.params.id, req.body);
  res.status(duplicate ? 200 : 201).json({ payment, duplicate });
});

// ----- Resumo e histórico -----
export const summary = asyncHandler(async (req, res) => {
  res.json(await financeService.summary(req.user, req.query));
});

export const listEntries = asyncHandler(async (req, res) => {
  res.json(await financeService.listEntries(req.user, req.query));
});

export const timeseries = asyncHandler(async (req, res) => {
  res.json(await financeService.timeseries(req.user, req.query));
});

export const movements = asyncHandler(async (req, res) => {
  res.json(await financeService.movements(req.user, req.query));
});

export const categories = asyncHandler(async (req, res) => {
  res.json(await financeService.categories(req.user));
});

// ----- Despesas -----
export const listExpenses = asyncHandler(async (req, res) => {
  res.json(await expenseService.list(req.user, req.query));
});

export const getExpense = asyncHandler(async (req, res) => {
  res.json({ expense: await expenseService.getById(req.user, req.params.id) });
});

export const createExpense = asyncHandler(async (req, res) => {
  res.status(201).json({ expense: await expenseService.create(req.user, req.body) });
});

export const updateExpense = asyncHandler(async (req, res) => {
  res.json({ expense: await expenseService.update(req.user, req.params.id, req.body) });
});

export const voidExpense = asyncHandler(async (req, res) => {
  res.json({ expense: await expenseService.voidExpense(req.user, req.params.id, req.body) });
});
