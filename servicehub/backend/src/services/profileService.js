// Mantém Client/Professional coerentes com o perfil (role) do User.
// "tx" pode ser o prisma normal ou uma transação.

// Cria o cadastro de cliente/profissional se ele ainda não existir.
export async function ensureProfile(tx, user) {
  if (user.role === 'CLIENT') {
    const exists = await tx.client.findUnique({ where: { userId: user.id } });
    if (!exists) {
      await tx.client.create({
        data: { companyId: user.companyId, userId: user.id, name: user.name, email: user.email },
      });
    }
  }
  if (user.role === 'PROFESSIONAL') {
    const exists = await tx.professional.findUnique({ where: { userId: user.id } });
    if (!exists) {
      await tx.professional.create({ data: { companyId: user.companyId, userId: user.id } });
    }
  }
}

// Quando o administrador troca o perfil de alguém:
// - o cadastro do perfil antigo é desativado (o histórico é preservado);
// - o cadastro do perfil novo é criado ou reativado.
export async function syncProfileOnRoleChange(tx, user, previousRole) {
  if (previousRole === 'CLIENT') {
    await tx.client.updateMany({ where: { userId: user.id }, data: { active: false } });
  }
  if (previousRole === 'PROFESSIONAL') {
    await tx.professional.updateMany({ where: { userId: user.id }, data: { active: false } });
  }

  if (user.role === 'CLIENT') {
    await tx.client.upsert({
      where: { userId: user.id },
      create: { companyId: user.companyId, userId: user.id, name: user.name, email: user.email },
      update: { active: true },
    });
  }
  if (user.role === 'PROFESSIONAL') {
    await tx.professional.upsert({
      where: { userId: user.id },
      create: { companyId: user.companyId, userId: user.id },
      update: { active: true },
    });
  }
}
