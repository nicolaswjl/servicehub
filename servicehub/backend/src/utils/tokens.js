import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { env } from '../config/env.js';

// Access token: JWT curto (15 min). Leva o id do usuário (subject), a empresa e o perfil.
export function signAccessToken(user) {
  return jwt.sign({ role: user.role, companyId: user.companyId }, env.jwtSecret, {
    subject: user.id,
    expiresIn: env.jwtExpiresIn,
    algorithm: 'HS256',
  });
}

// Lança erro se o token for inválido, adulterado ou estiver expirado.
export function verifyAccessToken(token) {
  return jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
}

// Refresh token: texto aleatório (não é JWT). Só o hash dele vai para o banco.
export function generateRefreshToken() {
  return crypto.randomBytes(48).toString('hex');
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}
