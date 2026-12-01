import bcrypt from 'bcrypt';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';
import { signAccessToken, generateRefreshToken, hashToken } from '../utils/tokens.js';
import * as audit from './auditService.js';
import { ensureProfile } from './profileService.js';

// Hash falso usado para gastar o mesmo tempo quando o usuário não existe
// (evita descobrir quais e-mails estão cadastrados medindo o tempo de resposta).
const DUMMY_HASH = bcrypt.hashSync('senha-falsa-1234', env.bcryptRounds);

const isUniqueError = (error) => error?.code === 'P2002';

async function createSession(user, client = prisma) {
  const raw = generateRefreshToken();
  await client.session.create({
    data: {
      companyId: user.companyId,
      userId: user.id,
      tokenHash: hashToken(raw),
      expiresAt: new Date(Date.now() + env.refreshTokenDays * 24 * 60 * 60 * 1000),
    },
  });
  return raw;
}

async function issueTokens(user, client = prisma) {
  return {
    accessToken: signAccessToken(user),
    refreshToken: await createSession(user, client),
    expiresIn: env.jwtExpiresIn,
  };
}

// Cria uma empresa nova e o primeiro administrador dela, tudo em uma transação.
export async function registerCompany({ companyName, slug, name, email, password }) {
  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
  try {
    return await prisma.$transaction(async (tx) => {
      const company = await tx.company.create({ data: { name: companyName, slug } });
      const user = await tx.user.create({
        data: { companyId: company.id, name, email, passwordHash, role: 'ADMIN' },
      });
      await audit.record(
        { companyId: company.id, actorId: user.id, action: 'COMPANY_CREATED', entity: 'Company', entityId: company.id, details: { slug } },
        tx
      );
      await audit.record(
        { companyId: company.id, actorId: user.id, action: 'USER_CREATED', entity: 'User', entityId: user.id, details: { role: 'ADMIN' } },
        tx
      );
      return { company, user };
    });
  } catch (error) {
    if (isUniqueError(error)) throw new AppError(409, 'Este identificador de empresa já está em uso');
    throw error;
  }
}

// Cadastro público: o perfil é SEMPRE CLIENT (não vem do corpo da requisição).
export async function registerClient({ companySlug, name, email, password }) {
  const company = await prisma.company.findUnique({ where: { slug: companySlug } });
  if (!company) throw new AppError(404, 'Empresa não encontrada');

  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
  try {
    return await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { companyId: company.id, name, email, passwordHash, role: 'CLIENT' },
      });
      // Todo cliente com conta também tem um cadastro de cliente (tabela Client).
      await ensureProfile(tx, user);
      await audit.record(
        { companyId: company.id, actorId: user.id, action: 'USER_CREATED', entity: 'User', entityId: user.id, details: { role: 'CLIENT', selfRegistered: true } },
        tx
      );
      return user;
    });
  } catch (error) {
    if (isUniqueError(error)) throw new AppError(409, 'E-mail já cadastrado nesta empresa');
    throw error;
  }
}

export async function login({ companySlug, email, password }) {
  const company = await prisma.company.findUnique({ where: { slug: companySlug } });
  const user = company
    ? await prisma.user.findUnique({ where: { companyId_email: { companyId: company.id, email } } })
    : null;

  const passwordOk = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  // Mesma mensagem para qualquer falha: não revelamos se o e-mail existe.
  if (!user || !passwordOk || !user.active) {
    // Falha de login de um usuário que existe: fica na auditoria (nunca a senha digitada).
    if (user) {
      await audit.record({ companyId: user.companyId, actorId: user.id, action: 'LOGIN_FAILED', entity: 'User', entityId: user.id, details: { reason: user.active ? 'wrong_credentials' : 'inactive_user' } });
    }
    throw new AppError(401, 'E-mail ou senha inválidos');
  }

  const tokens = await issueTokens(user);
  await audit.record({ companyId: user.companyId, actorId: user.id, action: 'USER_LOGIN', entity: 'User', entityId: user.id });
  return { user, ...tokens };
}

// Troca um refresh token por um novo par de tokens (rotação).
export async function refresh(rawToken) {
  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    include: { user: true },
  });
  if (!session) throw new AppError(401, 'Sessão inválida');

  // Token já usado/revogado sendo apresentado de novo: pode ter sido roubado.
  // Por segurança, encerramos todas as sessões desse usuário.
  if (session.revokedAt) {
    await prisma.session.updateMany({
      where: { userId: session.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await audit.record({ companyId: session.companyId, actorId: session.userId, action: 'SESSION_REUSE_DETECTED', entity: 'User', entityId: session.userId, details: { result: 'all_sessions_closed' } });
    throw new AppError(401, 'Sessão inválida');
  }
  if (session.expiresAt <= new Date() || !session.user.active) {
    throw new AppError(401, 'Sessão expirada');
  }

  return prisma.$transaction(async (tx) => {
    // "Reivindica" o token de forma atômica: só UMA requisição consegue marcá-lo como usado.
    // Sem isso, duas requisições simultâneas com o mesmo refresh token gerariam duas sessões novas.
    const claimed = await tx.session.updateMany({ where: { id: session.id, revokedAt: null }, data: { revokedAt: new Date() } });
    if (claimed.count === 0) throw new AppError(401, 'Sessão inválida');
    const tokens = await issueTokens(session.user, tx);
    return { user: session.user, ...tokens };
  });
}

export async function logout(rawToken) {
  await prisma.session.updateMany({
    where: { tokenHash: hashToken(rawToken), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

// Troca da própria senha. Encerra TODAS as sessões (inclusive de outros aparelhos) e devolve
// tokens novos, para quem trocou continuar logado neste aparelho.
export async function changePassword(actor, { currentPassword, newPassword }) {
  const user = await prisma.user.findFirst({ where: { id: actor.id, companyId: actor.companyId, active: true } });
  if (!user) throw new AppError(401, 'Usuário inválido ou inativo');
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    // 400 (e não 401) para o front não confundir com "sessão expirada" e deslogar a pessoa.
    throw new AppError(400, 'Senha atual incorreta');
  }
  const passwordHash = await bcrypt.hash(newPassword, env.bcryptRounds);

  return prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { passwordHash } });
    await tx.session.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit.record({ companyId: user.companyId, actorId: user.id, action: 'CREDENTIALS_CHANGED', entity: 'User', entityId: user.id }, tx);
    return { user, ...(await issueTokens(user, tx)) };
  });
}
