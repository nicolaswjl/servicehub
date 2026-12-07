import { Router } from 'express';
import * as controller from '../controllers/financeController.js';
import { validate } from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { summaryQuerySchema, listEntriesQuerySchema, timeseriesQuerySchema, movementsQuerySchema } from '../validators/finance.js';

const router = Router();

// Resumo e histórico financeiro da empresa: somente administrador.
router.use(authenticate, authorize('ADMIN'));

router.get('/summary', validate({ query: summaryQuerySchema }), controller.summary);
router.get('/entries', validate({ query: listEntriesQuerySchema }), controller.listEntries);
router.get('/timeseries', validate({ query: timeseriesQuerySchema }), controller.timeseries);
router.get('/movements', validate({ query: movementsQuerySchema }), controller.movements);
router.get('/categories', controller.categories);

export default router;
