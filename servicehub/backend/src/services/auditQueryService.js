import { prisma } from '../config/prisma.js';
import { sanitize } from './auditService.js';

// Consulta da trilha de auditoria da empresa (somente leitura: não existe rota para editar ou apagar).
export async function list(actor, query) {
  const where = { companyId: actor.companyId };
  if (query.action) where.action = query.action;
  if (query.entity) where.entity = query.entity;
  if (query.entityId) where.entityId = query.entityId;
  if (query.actorId) where.actorId = query.actorId;
  if (query.from || query.to) {
    where.createdAt = { ...(query.from ? { gte: query.from } : {}), ...(query.to ? { lt: query.to } : {}) };
  }

  const [total, rows] = await prisma.$transaction([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      select: {
        id: true,
        action: true,
        entity: true,
        entityId: true,
        details: true,
        createdAt: true,
        actor: { select: { id: true, name: true, role: true } },
      },
      orderBy: [{ createdAt: query.order }, { id: 'asc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);
  // Defesa extra: mesmo que algum registro antigo tenha campo proibido, ele não sai pela API.
  return { data: rows.map((r) => ({ ...r, details: r.details ? sanitize(r.details) : null })), page: query.page, pageSize: query.pageSize, total };
}
