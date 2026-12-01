import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { verifyAccessToken } from '../utils/tokens.js';

// Exige "Authorization: Bearer <token>" e carrega o usuário atual em req.user.
// Consultamos o banco a cada requisição para que desativar um usuário ou mudar seu perfil
// tenha efeito imediato (um JWT sozinho continuaria válido até expirar).
export const authenticate = asyncHandler(async (req, res, next) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) {
    throw new AppError(401, 'Token não informado');
  }

  let payload;
  try {
    payload = verifyAccessToken(token);
  } catch {
    throw new AppError(401, 'Token inválido ou expirado');
  }

  const user = await prisma.user.findFirst({
    where: { id: payload.sub, companyId: payload.companyId, active: true },
    select: { id: true, companyId: true, name: true, email: true, role: true },
  });
  if (!user) {
    throw new AppError(401, 'Usuário inválido ou inativo');
  }

  // O perfil vem do banco, não do token.
  req.user = user;
  next();
});
