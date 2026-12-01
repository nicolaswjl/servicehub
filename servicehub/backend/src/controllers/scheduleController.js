import * as scheduleService from '../services/scheduleService.js';
import * as availabilityService from '../services/availabilityService.js';
import * as companyService from '../services/companyService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getWorkingHours = asyncHandler(async (req, res) => {
  res.json(await scheduleService.getWorkingHours(req.user, req.params.id));
});

export const setWorkingHours = asyncHandler(async (req, res) => {
  res.json(await scheduleService.setWorkingHours(req.user, req.params.id, req.body.days));
});

export const listBlocked = asyncHandler(async (req, res) => {
  res.json(await scheduleService.listBlocked(req.user, req.params.id, req.query));
});

export const createBlocked = asyncHandler(async (req, res) => {
  res.status(201).json({ blockedTime: await scheduleService.createBlocked(req.user, req.params.id, req.body) });
});

export const deleteBlocked = asyncHandler(async (req, res) => {
  await scheduleService.deleteBlocked(req.user, req.params.id, req.params.blockId);
  res.status(204).send();
});

export const availability = asyncHandler(async (req, res) => {
  res.json(await availabilityService.getAvailability(req.user, req.query));
});

export const getCompany = asyncHandler(async (req, res) => {
  res.json({ company: await companyService.get(req.user) });
});

export const updateCompany = asyncHandler(async (req, res) => {
  res.json({ company: await companyService.update(req.user, req.body) });
});
