import * as appointmentService from '../services/appointmentService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const create = asyncHandler(async (req, res) => {
  res.status(201).json({ appointment: await appointmentService.create(req.user, req.body) });
});

export const list = asyncHandler(async (req, res) => {
  res.json(await appointmentService.list(req.user, req.query));
});

export const getById = asyncHandler(async (req, res) => {
  res.json({ appointment: await appointmentService.getById(req.user, req.params.id) });
});

export const confirm = asyncHandler(async (req, res) => {
  res.json({ appointment: await appointmentService.confirm(req.user, req.params.id) });
});

export const cancel = asyncHandler(async (req, res) => {
  res.json({ appointment: await appointmentService.cancel(req.user, req.params.id, req.body) });
});

export const start = asyncHandler(async (req, res) => {
  res.json({ appointment: await appointmentService.start(req.user, req.params.id) });
});

export const complete = asyncHandler(async (req, res) => {
  res.json({ appointment: await appointmentService.complete(req.user, req.params.id, req.body) });
});

export const noShow = asyncHandler(async (req, res) => {
  res.json({ appointment: await appointmentService.noShow(req.user, req.params.id) });
});

export const setProfessionalNotes = asyncHandler(async (req, res) => {
  res.json({ appointment: await appointmentService.setProfessionalNotes(req.user, req.params.id, req.body) });
});

export const reschedule = asyncHandler(async (req, res) => {
  res.json({ appointment: await appointmentService.reschedule(req.user, req.params.id, req.body) });
});
