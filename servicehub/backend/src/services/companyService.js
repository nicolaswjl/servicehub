import { prisma } from '../config/prisma.js';
import * as audit from './auditService.js';

const companySelect = { id: true, name: true, slug: true, timezone: true, cancellationHoursBefore: true };

export const get = (actor) => prisma.company.findUnique({ where: { id: actor.companyId }, select: companySelect });

export async function update(actor, changes) {
  return prisma.$transaction(async (tx) => {
    await tx.company.update({ where: { id: actor.companyId }, data: changes });
    await audit.record(
      { companyId: actor.companyId, actorId: actor.id, action: 'COMPANY_SETTINGS_CHANGED', entity: 'Company', entityId: actor.companyId, details: { changes } },
      tx
    );
    return tx.company.findUnique({ where: { id: actor.companyId }, select: companySelect });
  });
}
