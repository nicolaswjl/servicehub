import * as userService from '../services/userService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

// Repare: o companyId SEMPRE vem de req.user (token), nunca do corpo ou da URL.
export const list = asyncHandler(async (req, res) => {
  res.json(await userService.list(req.user.companyId, req.query));
});

export const getById = asyncHandler(async (req, res) => {
  res.json({ user: await userService.getById(req.user.companyId, req.params.id) });
});

export const create = asyncHandler(async (req, res) => {
  res.status(201).json({ user: await userService.create(req.user, req.body) });
});

export const update = asyncHandler(async (req, res) => {
  res.json({ user: await userService.update(req.user, req.params.id, req.body) });
});

export const resetPassword = asyncHandler(async (req, res) => {
  await userService.resetPassword(req.user, req.params.id, req.body);
  res.status(204).send();
});
