import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const base = {
  standardHeaders: true,
  legacyHeaders: false,
  // Nos testes automatizados o limite fica desligado.
  skip: () => env.isTest,
};

// Login: no máximo 10 tentativas a cada 15 minutos por IP.
export const loginLimiter = rateLimit({
  ...base,
  windowMs: 15 * 60 * 1000,
  limit: 10,
  message: { message: 'Muitas tentativas de login. Tente novamente em alguns minutos.' },
});

// Cadastros: no máximo 20 por hora por IP.
export const registerLimiter = rateLimit({
  ...base,
  windowMs: 60 * 60 * 1000,
  limit: 20,
  message: { message: 'Muitos cadastros a partir deste endereço. Tente novamente mais tarde.' },
});
