import { Router } from 'express';
import * as controller from '../controllers/reportController.js';
import { validate } from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { appointmentsReportQuerySchema, paymentsReportQuerySchema, expensesReportQuerySchema } from '../validators/reports.js';

const router = Router();

// Relatórios (JSON ou CSV com ?format=csv): somente administrador.
router.use(authenticate, authorize('ADMIN'));

router.get('/appointments', validate({ query: appointmentsReportQuerySchema }), controller.appointmentsReport);
router.get('/payments', validate({ query: paymentsReportQuerySchema }), controller.paymentsReport);
router.get('/expenses', validate({ query: expensesReportQuerySchema }), controller.expensesReport);

export default router;
