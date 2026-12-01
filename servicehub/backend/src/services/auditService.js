import { prisma } from '../config/prisma.js';

// Campos que NUNCA podem ir para a auditoria.
const FORBIDDEN_KEYS = ['password', 'passwordhash', 'token', 'refreshtoken', 'accesstoken', 'tokenhash', 'secret'];

export function sanitize(value) {
  if (Array.isArray(value)) return value.map(sanitize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !FORBIDDEN_KEYS.includes(key.toLowerCase()))
        .map(([key, val]) => [key, sanitize(val)])
    );
  }
  return value;
}

// "client" pode ser uma transação (tx), para gravar a auditoria junto com a operação.
export async function record({ companyId, actorId = null, action, entity, entityId = null, details = null }, client = prisma) {
  return client.auditLog.create({
    data: { companyId, actorId, action, entity, entityId, details: details ? sanitize(details) : undefined },
  });
}
