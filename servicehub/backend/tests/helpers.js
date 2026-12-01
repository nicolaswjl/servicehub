import request from 'supertest';
import app from '../src/app.js';
import { prisma } from '../src/config/prisma.js';

export const PASSWORD = 'Senha1234';
const uid = () => Math.random().toString(36).slice(2, 10);

// Toda empresa criada nos testes tem slug começando com "test-".
// O cleanup apaga APENAS essas, então não mexe em dados reais do banco de desenvolvimento.
export async function createCompanyWithAdmin() {
  const slug = `test-${uid()}`;
  const email = `admin-${uid()}@example.com`;
  const reg = await request(app)
    .post('/auth/register-company')
    .send({ companyName: 'Empresa Teste', slug, name: 'Admin Teste', email, password: PASSWORD });
  const login = await request(app).post('/auth/login').send({ companySlug: slug, email, password: PASSWORD });
  return {
    slug,
    email,
    company: reg.body.company,
    admin: reg.body.user,
    accessToken: login.body.accessToken,
    refreshToken: login.body.refreshToken,
  };
}

export async function createClient(slug) {
  const email = `cliente-${uid()}@example.com`;
  const reg = await request(app)
    .post('/auth/register')
    .send({ companySlug: slug, name: 'Cliente Teste', email, password: PASSWORD });
  const login = await request(app).post('/auth/login').send({ companySlug: slug, email, password: PASSWORD });
  return { email, user: reg.body.user, accessToken: login.body.accessToken, refreshToken: login.body.refreshToken };
}

// Cria usuário pelo administrador (permite escolher o perfil) e faz login com ele.
export async function createUserAs(adminToken, slug, role) {
  const email = `${role.toLowerCase()}-${uid()}@example.com`;
  const created = await request(app)
    .post('/users')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({ name: `${role} Teste`, email, password: PASSWORD, role });
  const login = await request(app).post('/auth/login').send({ companySlug: slug, email, password: PASSWORD });
  return { email, user: created.body.user, accessToken: login.body.accessToken, refreshToken: login.body.refreshToken };
}

export async function cleanupTestData() {
  const companies = await prisma.company.findMany({ where: { slug: { startsWith: 'test-' } }, select: { id: true } });
  const ids = companies.map((c) => c.id);
  await prisma.auditLog.deleteMany({ where: { companyId: { in: ids } } });
  await prisma.notification.deleteMany({ where: { companyId: { in: ids } } });
  await prisma.session.deleteMany({ where: { companyId: { in: ids } } });
  await prisma.paymentEntry.deleteMany({ where: { companyId: { in: ids } } });
  await prisma.payment.deleteMany({ where: { companyId: { in: ids } } });
  await prisma.expense.deleteMany({ where: { companyId: { in: ids } } });
  await prisma.appointmentHistory.deleteMany({ where: { companyId: { in: ids } } });
  await prisma.appointment.deleteMany({ where: { companyId: { in: ids } } });
  await prisma.blockedTime.deleteMany({ where: { companyId: { in: ids } } });
  await prisma.workingHours.deleteMany({ where: { companyId: { in: ids } } });
  await prisma.professionalService.deleteMany({ where: { companyId: { in: ids } } });
  await prisma.service.deleteMany({ where: { companyId: { in: ids } } });
  await prisma.serviceCategory.deleteMany({ where: { companyId: { in: ids } } });
  await prisma.client.deleteMany({ where: { companyId: { in: ids } } });
  await prisma.professional.deleteMany({ where: { companyId: { in: ids } } });
  await prisma.user.deleteMany({ where: { companyId: { in: ids } } });
  await prisma.company.deleteMany({ where: { id: { in: ids } } });
}

export { app, prisma, request };
