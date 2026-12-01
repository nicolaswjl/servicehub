import app from './app.js';
import { env } from './config/env.js';
import { prisma } from './config/prisma.js';

const server = app.listen(env.port, () => {
  console.log(`API rodando em http://localhost:${env.port}`);
  console.log(`Documentação (Swagger): http://localhost:${env.port}/docs`);
});

// Encerramento limpo: para de aceitar conexões, espera as em andamento e fecha o banco.
// (O Docker/hospedagem envia SIGTERM ao reiniciar ou fazer novo deploy.)
async function shutdown(signal) {
  console.log(`${signal} recebido, encerrando...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10000).unref(); // não fica preso para sempre
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
