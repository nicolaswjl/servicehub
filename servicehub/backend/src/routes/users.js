import { Router } from 'express';
import * as controller from '../controllers/userController.js';
import { validate } from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { idParamSchema, createUserSchema, updateUserSchema, listUsersQuerySchema, resetPasswordSchema } from '../validators/users.js';

const router = Router();

// Tudo aqui exige login E perfil de administrador.
router.use(authenticate, authorize('ADMIN'));

router.get('/', validate({ query: listUsersQuerySchema }), controller.list);
router.post('/', validate({ body: createUserSchema }), controller.create);
router.get('/:id', validate({ params: idParamSchema }), controller.getById);
router.patch('/:id', validate({ params: idParamSchema, body: updateUserSchema }), controller.update);

router.post('/:id/reset-password', validate({ params: idParamSchema, body: resetPasswordSchema }), controller.resetPassword);

export default router;
