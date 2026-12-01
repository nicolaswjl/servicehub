import 'dotenv/config';

const nodeEnv = process.env.NODE_ENV || 'development';
const isTest = nodeEnv === 'test';

// Em produção/desenvolvimento, exigimos um segredo forte. Nos testes, usamos um valor fixo.
let jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret && isTest) {
  jwtSecret = 'segredo-somente-para-testes-1234567890-abcdefghij';
}
if (!jwtSecret || jwtSecret.length < 32) {
  throw new Error('JWT_SECRET ausente ou curto demais (mínimo de 32 caracteres). Veja backend/.env.example');
}

// Centraliza as variáveis de ambiente em um só lugar.
export const env = {
  port: Number(process.env.PORT) || 3333,
  nodeEnv,
  isTest,
  // Atrás de proxy/hospedagem (Render, Nginx...), informe quantos proxies existem (ex.: 1) para o limite de tentativas ver o IP real.
  trustProxy: process.env.TRUST_PROXY ? Number(process.env.TRUST_PROXY) : false,
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '15m',
  refreshTokenDays: Number(process.env.REFRESH_TOKEN_DAYS) || 7,
  // Nos testes usamos custo baixo para o bcrypt não deixar a suíte lenta.
  bcryptRounds: isTest ? 4 : Number(process.env.BCRYPT_ROUNDS) || 10,
};
