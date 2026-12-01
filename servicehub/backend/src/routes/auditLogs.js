import { Router } from 'express';
import * as controller from '../controllers/notificationController.js';
import { validate } from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { listAuditQuerySchema } from '../validators/notifications.js';

const router = Router();

// Trilha de auditoria: somente administrador, somente leitura.
router.get('/', authenticate, authorize('ADMIN'), validate({ query: listAuditQuerySchema }), controller.listAudit);

export default router;
