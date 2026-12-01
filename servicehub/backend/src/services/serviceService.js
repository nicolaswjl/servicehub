import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { ensureProfile } from './profileService.js';
import * as audit from './auditService.js';

const isAdmin = (actor) => actor.role === 'ADMIN';

const serviceSelect = {
  id: true,
  companyId: true,
  categoryId: true,
  name: true,
  description: true,
  price: true,
  durationMinutes: true,
  imageUrl: true,
  active: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, name: true } },
};

// O Prisma devolve Decimal (objeto). Convertemos para texto com 2 casas ("49.90"),
// que é exato e não sofre erro de arredondamento do float.
const serviceView = (s) => ({ ...s, price: s.price.toFixed(2) });

// Quando uma categoria é informada, ela precisa existir NESTA empresa e estar ativa.
async function assertCategoryUsable(companyId, categoryId) {
  const category = await prisma.serviceCategory.findFirst({ where: { id: categoryId, companyId } });
  if (!category) throw new AppError(400, 'Categoria inválida');
  if (!category.active) throw new AppError(400, 'Categoria inativa');
}

async function nameTaken(companyId, name, ignoreId) {
  const found = await prisma.service.findFirst({
    where: { companyId, name: { equals: name, mode: 'insensitive' }, ...(ignoreId ? { id: { not: ignoreId } } : {}) },
    select: { id: true },
  });
  return Boolean(found);
}

export async function list(actor, { page, pageSize, search, categoryId, professionalId, active }) {
  const where = { companyId: actor.companyId };
  if (isAdmin(actor)) {
    if (active) where.active = active === 'true';
  } else {
    where.active = true;
  }
  if (categoryId) where.categoryId = categoryId;
  if (professionalId) where.professionals = { some: { professionalId, companyId: actor.companyId } };
  if (search) {
    where.OR = [
      { name: { contains: search, mode: 'insensitive' } },
      { description: { contains: search, mode: 'insensitive' } },
    ];
  }

  const [total, rows] = await prisma.$transaction([
    prisma.service.count({ where }),
    prisma.service.findMany({
      where,
      select: serviceSelect,
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
  ]);
  return { data: rows.map(serviceView), page, pageSize, total };
}

// Profissionais habilitados de um serviço. Não administradores só veem os ativos.
async function professionalsOfService(actor, serviceId) {
  const links = await prisma.professionalService.findMany({
    where: { serviceId, companyId: actor.companyId },
    select: { professional: { select: { id: true, active: true, specialty: true, user: { select: { name: true } } } } },
  });
  return links
    .map((l) => l.professional)
    .filter((p) => isAdmin(actor) || p.active)
    .map((p) => ({ id: p.id, name: p.user.name, specialty: p.specialty, active: p.active }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function getById(actor, id) {
  const where = { id, companyId: actor.companyId };
  if (!isAdmin(actor)) where.active = true;
  const service = await prisma.service.findFirst({ where, select: serviceSelect });
  if (!service) throw new AppError(404, 'Serviço não encontrado');
  return { ...serviceView(service), professionals: await professionalsOfService(actor, id) };
}

export async function create(actor, { name, description, price, durationMinutes, categoryId, imageUrl }) {
  if (categoryId) await assertCategoryUsable(actor.companyId, categoryId);
  if (await nameTaken(actor.companyId, name)) throw new AppError(409, 'Já existe um serviço com este nome');

  return prisma.$transaction(async (tx) => {
    const service = await tx.service.create({
      data: { companyId: actor.companyId, name, description, price: price.toFixed(2), durationMinutes, categoryId, imageUrl },
      select: serviceSelect,
    });
    await audit.record(
      {
        companyId: actor.companyId,
        actorId: actor.id,
        action: 'SERVICE_CREATED',
        entity: 'Service',
        entityId: service.id,
        details: { name, price: price.toFixed(2), durationMinutes },
      },
      tx
    );
    return serviceView(service);
  });
}

export async function update(actor, id, changes) {
  const target = await prisma.service.findFirst({ where: { id, companyId: actor.companyId }, select: serviceSelect });
  if (!target) throw new AppError(404, 'Serviço não encontrado');

  // Só valida a categoria se ela estiver mudando (permite manter serviço em categoria que ficou inativa).
  if (changes.categoryId && changes.categoryId !== target.categoryId) {
    await assertCategoryUsable(actor.companyId, changes.categoryId);
  }
  if (changes.name !== undefined && (await nameTaken(actor.companyId, changes.name, id))) {
    throw new AppError(409, 'Já existe um serviço com este nome');
  }

  const data = { ...changes };
  if (changes.price !== undefined) data.price = changes.price.toFixed(2);

  return prisma.$transaction(async (tx) => {
    await tx.service.updateMany({ where: { id, companyId: actor.companyId }, data });
    await audit.record(
      {
        companyId: actor.companyId,
        actorId: actor.id,
        action: 'SERVICE_UPDATED',
        entity: 'Service',
        entityId: id,
        // Guardamos o preço antigo e o novo, para rastrear alterações de valor.
        details: { changes: data, ...(data.price !== undefined ? { previousPrice: target.price.toFixed(2) } : {}) },
      },
      tx
    );
    const updated = await tx.service.findFirst({ where: { id, companyId: actor.companyId }, select: serviceSelect });
    return serviceView(updated);
  });
}

// ---------- Vínculo serviço <-> profissional ----------

// Substitui TODOS os profissionais habilitados de um serviço.
export async function setProfessionals(actor, serviceId, professionalIds) {
  const ids = [...new Set(professionalIds)];
  const service = await prisma.service.findFirst({ where: { id: serviceId, companyId: actor.companyId }, select: { id: true } });
  if (!service) throw new AppError(404, 'Serviço não encontrado');

  // Todos precisam existir NESTA empresa e estar ativos.
  const valid = await prisma.professional.count({ where: { id: { in: ids }, companyId: actor.companyId, active: true } });
  if (valid !== ids.length) throw new AppError(400, 'Profissional inválido ou inativo na lista');

  await prisma.$transaction(async (tx) => {
    await tx.professionalService.deleteMany({ where: { serviceId, companyId: actor.companyId } });
    if (ids.length > 0) {
      await tx.professionalService.createMany({
        data: ids.map((professionalId) => ({ professionalId, serviceId, companyId: actor.companyId })),
      });
    }
    await audit.record(
      { companyId: actor.companyId, actorId: actor.id, action: 'SERVICE_PROFESSIONALS_CHANGED', entity: 'Service', entityId: serviceId, details: { professionalIds: ids } },
      tx
    );
  });
  return getById(actor, serviceId);
}

// Substitui TODOS os serviços que um profissional executa.
export async function setForProfessional(actor, professionalId, serviceIds) {
  const ids = [...new Set(serviceIds)];
  const professional = await prisma.professional.findFirst({ where: { id: professionalId, companyId: actor.companyId }, select: { id: true } });
  if (!professional) throw new AppError(404, 'Profissional não encontrado');

  const valid = await prisma.service.count({ where: { id: { in: ids }, companyId: actor.companyId, active: true } });
  if (valid !== ids.length) throw new AppError(400, 'Serviço inválido ou inativo na lista');

  await prisma.$transaction(async (tx) => {
    await tx.professionalService.deleteMany({ where: { professionalId, companyId: actor.companyId } });
    if (ids.length > 0) {
      await tx.professionalService.createMany({
        data: ids.map((serviceId) => ({ professionalId, serviceId, companyId: actor.companyId })),
      });
    }
    await audit.record(
      { companyId: actor.companyId, actorId: actor.id, action: 'PROFESSIONAL_SERVICES_CHANGED', entity: 'Professional', entityId: professionalId, details: { serviceIds: ids } },
      tx
    );
  });
  return listForProfessional(actor, professionalId);
}

// Serviços que um profissional executa. Não administradores só veem profissional e serviços ativos.
export async function listForProfessional(actor, professionalId) {
  const where = { id: professionalId, companyId: actor.companyId };
  if (!isAdmin(actor)) where.active = true;
  const professional = await prisma.professional.findFirst({ where, select: { id: true } });
  if (!professional) throw new AppError(404, 'Profissional não encontrado');

  const serviceWhere = { companyId: actor.companyId };
  if (!isAdmin(actor)) serviceWhere.active = true;

  const links = await prisma.professionalService.findMany({
    where: { professionalId, companyId: actor.companyId, service: serviceWhere },
    select: { service: { select: serviceSelect } },
  });
  const data = links.map((l) => serviceView(l.service)).sort((a, b) => a.name.localeCompare(b.name));
  return { data };
}

// Atalho para o profissional logado consultar os próprios serviços.
export async function listForMe(actor) {
  await ensureProfile(prisma, actor);
  const mine = await prisma.professional.findFirst({ where: { userId: actor.id, companyId: actor.companyId }, select: { id: true } });
  if (!mine) throw new AppError(404, 'Cadastro de profissional não encontrado');
  return listForProfessional(actor, mine.id);
}
