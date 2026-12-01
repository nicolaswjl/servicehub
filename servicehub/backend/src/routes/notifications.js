import { Router } from 'express';
import * as controller from '../controllers/notificationController.js';
import { validate } from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import { idParamSchema } from '../validators/users.js';
import { listNotificationsQuerySchema } from '../validators/notifications.js';

const router = Router();

// Qualquer usuário logado, mas cada um só vê e altera as PRÓPRIAS notificações.
router.use(authenticate);

router.get('/', validate({ query: listNotificationsQuerySchema }), controller.list);
router.get('/unread-count', controller.unreadCount);
router.post('/read-all', controller.markAllRead);
router.post('/:id/read', validate({ params: idParamSchema }), controller.markRead);

export default router;
