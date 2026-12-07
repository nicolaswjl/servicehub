import { Router } from 'express';
import * as controller from '../controllers/clientController.js';
import { validate } from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { idParamSchema } from '../validators/users.js';
import {
  createClientSchema,
  updateClientSchema,
  updateMyClientSchema,
  listClientsQuerySchema,
  clientSummaryQuerySchema,
} from '../validators/clients.js';

const router = Router();

router.use(authenticate);

// O cliente consulta e edita o próprio cadastro. Estas rotas vêm ANTES de "/:id",
// senão o Express trataria "me" como se fosse um id.
router.get('/me', authorize('CLIENT'), controller.getMine);
router.patch('/me', authorize('CLIENT'), validate({ body: updateMyClientSchema }), controller.updateMine);

// Gestão de clientes: somente administrador.
router.get('/', authorize('ADMIN'), validate({ query: listClientsQuerySchema }), controller.list);
router.get('/summary', authorize('ADMIN'), validate({ query: clientSummaryQuerySchema }), controller.summary);
router.post('/', authorize('ADMIN'), validate({ body: createClientSchema }), controller.create);
router.get('/:id', authorize('ADMIN'), validate({ params: idParamSchema }), controller.getById);
router.patch('/:id', authorize('ADMIN'), validate({ params: idParamSchema, body: updateClientSchema }), controller.update);

export default router;
