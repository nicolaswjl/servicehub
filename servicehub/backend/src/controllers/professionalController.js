import * as professionalService from '../services/professionalService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const list = asyncHandler(async (req, res) => {
  res.json(await professionalService.list(req.user, req.query));
});

export const listSpecialties = asyncHandler(async (req, res) => {
  res.json(await professionalService.listSpecialties(req.user));
});

export const getById = asyncHandler(async (req, res) => {
  res.json({ professional: await professionalService.getById(req.user, req.params.id) });
});

export const getMine = asyncHandler(async (req, res) => {
  res.json({ professional: await professionalService.getMine(req.user) });
});

export const create = asyncHandler(async (req, res) => {
  res.status(201).json({ professional: await professionalService.create(req.user, req.body) });
});

export const update = asyncHandler(async (req, res) => {
  res.json({ professional: await professionalService.update(req.user, req.params.id, req.body) });
});
