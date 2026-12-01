import * as notificationService from '../services/notificationService.js';
import * as auditQueryService from '../services/auditQueryService.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const list = asyncHandler(async (req, res) => {
  res.json(await notificationService.list(req.user, req.query));
});
export const unreadCount = asyncHandler(async (req, res) => {
  res.json(await notificationService.unreadCount(req.user));
});
export const markRead = asyncHandler(async (req, res) => {
  res.json({ notification: await notificationService.markRead(req.user, req.params.id) });
});
export const markAllRead = asyncHandler(async (req, res) => {
  res.json(await notificationService.markAllRead(req.user));
});
export const listAudit = asyncHandler(async (req, res) => {
  res.json(await auditQueryService.list(req.user, req.query));
});
