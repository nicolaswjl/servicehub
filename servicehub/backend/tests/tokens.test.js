import { describe, it, expect } from 'vitest';
import jwt from 'jsonwebtoken';
import { env } from '../src/config/env.js';
import { signAccessToken, verifyAccessToken, generateRefreshToken, hashToken } from '../src/utils/tokens.js';

// Testes unitários: não precisam de banco de dados.
describe('tokens', () => {
  const user = { id: '11111111-1111-4111-8111-111111111111', companyId: 'c1', role: 'ADMIN' };

  it('assina e verifica o access token', () => {
    const payload = verifyAccessToken(signAccessToken(user));
    expect(payload.sub).toBe(user.id);
    expect(payload.companyId).toBe('c1');
    expect(payload.role).toBe('ADMIN');
  });

  it('rejeita token expirado', () => {
    const expired = jwt.sign({}, env.jwtSecret, { subject: user.id, expiresIn: -10 });
    expect(() => verifyAccessToken(expired)).toThrow();
  });

  it('rejeita token assinado com outro segredo', () => {
    const forged = jwt.sign({}, 'outro-segredo-qualquer-com-mais-de-32-caracteres', { subject: user.id });
    expect(() => verifyAccessToken(forged)).toThrow();
  });

  it('gera refresh tokens diferentes e hash determinístico', () => {
    const a = generateRefreshToken();
    const b = generateRefreshToken();
    expect(a).not.toBe(b);
    expect(hashToken(a)).toBe(hashToken(a));
    expect(hashToken(a)).not.toBe(a);
  });
});
