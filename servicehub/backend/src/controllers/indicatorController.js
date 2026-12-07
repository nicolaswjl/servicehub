import * as indicatorService from '../services/indicatorService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const forProfessional = asyncHandler(async (req, res) => {
  res.json(await indicatorService.professionalIndicators(req.user, req.params.id, req.query));
});

export const forMe = asyncHandler(async (req, res) => {
  res.json(await indicatorService.myIndicators(req.user, req.query));
});

export const summary = asyncHandler(async (req, res) => {
  res.json(await indicatorService.professionalsSummary(req.user, req.query));
});
