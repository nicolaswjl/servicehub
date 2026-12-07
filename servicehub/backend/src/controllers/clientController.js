import * as clientService from '../services/clientService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const list = asyncHandler(async (req, res) => {
  res.json(await clientService.list(req.user.companyId, req.query));
});

export const summary = asyncHandler(async (req, res) => {
  res.json(await clientService.summary(req.user.companyId, req.query));
});

export const getById = asyncHandler(async (req, res) => {
  res.json({ client: await clientService.getById(req.user.companyId, req.params.id) });
});

export const create = asyncHandler(async (req, res) => {
  res.status(201).json({ client: await clientService.create(req.user, req.body) });
});

export const update = asyncHandler(async (req, res) => {
  res.json({ client: await clientService.update(req.user, req.params.id, req.body) });
});

export const getMine = asyncHandler(async (req, res) => {
  res.json({ client: await clientService.getMine(req.user) });
});

export const updateMine = asyncHandler(async (req, res) => {
  res.json({ client: await clientService.updateMine(req.user, req.body) });
});
