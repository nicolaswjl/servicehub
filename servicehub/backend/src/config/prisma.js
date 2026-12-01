import { PrismaClient } from '@prisma/client';

// Uma única instância do Prisma para toda a aplicação.
export const prisma = new PrismaClient();
