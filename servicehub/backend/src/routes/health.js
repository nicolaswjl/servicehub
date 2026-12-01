import { Router } from 'express';
import { prisma } from '../config/prisma.js';

const router = Router();

// Verifica só se a API está de pé.
router.get('/', (req, res) => {
  res.json({ status: 'ok' });
});

// Verifica também a conexão com o PostgreSQL (executa um "SELECT 1").
router.get('/db', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    res.status(503).json({ status: 'error', database: 'unreachable' });
  }
});

export default router;
