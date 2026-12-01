// Escolhe explicitamente os campos que podem sair na API.
// Assim, passwordHash nunca vaza, mesmo se alguém esquecer de filtrar depois.
export function publicUser(user) {
  return {
    id: user.id,
    companyId: user.companyId,
    name: user.name,
    email: user.email,
    role: user.role,
    active: user.active,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function publicCompany(company) {
  return { id: company.id, name: company.name, slug: company.slug };
}
