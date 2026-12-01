import * as categoryService from '../services/categoryService.js';
import * as serviceService from '../services/serviceService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// ----- Categorias -----
export const listCategories = asyncHandler(async (req, res) => {
  res.json(await categoryService.list(req.user, req.query));
});

export const createCategory = asyncHandler(async (req, res) => {
  res.status(201).json({ category: await categoryService.create(req.user, req.body) });
});

export const updateCategory = asyncHandler(async (req, res) => {
  res.json({ category: await categoryService.update(req.user, req.params.id, req.body) });
});

// ----- Serviços -----
export const list = asyncHandler(async (req, res) => {
  res.json(await serviceService.list(req.user, req.query));
});

export const getById = asyncHandler(async (req, res) => {
  res.json({ service: await serviceService.getById(req.user, req.params.id) });
});

export const create = asyncHandler(async (req, res) => {
  res.status(201).json({ service: await serviceService.create(req.user, req.body) });
});

export const update = asyncHandler(async (req, res) => {
  res.json({ service: await serviceService.update(req.user, req.params.id, req.body) });
});

export const setProfessionals = asyncHandler(async (req, res) => {
  res.json({ service: await serviceService.setProfessionals(req.user, req.params.id, req.body.professionalIds) });
});

// ----- Serviços de um profissional (usados nas rotas de /professionals) -----
export const listForProfessional = asyncHandler(async (req, res) => {
  res.json(await serviceService.listForProfessional(req.user, req.params.id));
});

export const listForMe = asyncHandler(async (req, res) => {
  res.json(await serviceService.listForMe(req.user));
});

export const setForProfessional = asyncHandler(async (req, res) => {
  res.json(await serviceService.setForProfessional(req.user, req.params.id, req.body.serviceIds));
});
