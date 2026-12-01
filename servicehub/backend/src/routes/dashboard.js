import { Router } from 'express';
import * as controller from '../controllers/reportController.js';
import { validate } from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { dashboardQuerySchema } from '../validators/reports.js';

const router = Router();

// Painel geral da empresa: somente administrador.
// (O profissional vê os próprios números em GET /professionals/:id/indicators.)
router.get('/', authenticate, authorize('ADMIN'), validate({ query: dashboardQuerySchema }), controller.dashboard);

export default router;
