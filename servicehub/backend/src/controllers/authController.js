import * as authService from '../services/authService.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { publicUser, publicCompany } from '../utils/serializers.js';

export const registerCompany = asyncHandler(async (req, res) => {
  const { company, user } = await authService.registerCompany(req.body);
  res.status(201).json({ company: publicCompany(company), user: publicUser(user) });
});

export const registerClient = asyncHandler(async (req, res) => {
  const user = await authService.registerClient(req.body);
  res.status(201).json({ user: publicUser(user) });
});

export const login = asyncHandler(async (req, res) => {
  const { user, accessToken, refreshToken, expiresIn } = await authService.login(req.body);
  res.json({ user: publicUser(user), accessToken, refreshToken, expiresIn });
});

export const refresh = asyncHandler(async (req, res) => {
  const { user, accessToken, refreshToken, expiresIn } = await authService.refresh(req.body.refreshToken);
  res.json({ user: publicUser(user), accessToken, refreshToken, expiresIn });
});

export const logout = asyncHandler(async (req, res) => {
  await authService.logout(req.body.refreshToken);
  res.status(204).send();
});

export const me = (req, res) => {
  res.json({ user: req.user });
};

export const changePassword = asyncHandler(async (req, res) => {
  const { user, accessToken, refreshToken, expiresIn } = await authService.changePassword(req.user, req.body);
  res.json({ user: publicUser(user), accessToken, refreshToken, expiresIn });
});
