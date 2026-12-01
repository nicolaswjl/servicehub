import { Router } from 'express';
import * as controller from '../controllers/serviceController.js';
import { validate } from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { idParamSchema } from '../validators/users.js';
import {
  createServiceSchema,
  updateServiceSchema,
  listServicesQuerySchema,
  setServiceProfessionalsSchema,
} from '../validators/services.js';

const router = Router();

router.use(authenticate);

// Todos os perfis consultam (não administradores só veem serviços ativos).
router.get('/', validate({ query: listServicesQuerySchema }), controller.list);
router.get('/:id', validate({ params: idParamSchema }), controller.getById);

// Somente administrador cadastra, edita/desativa e define quem executa o serviço.
router.post('/', authorize('ADMIN'), validate({ body: createServiceSchema }), controller.create);
router.patch('/:id', authorize('ADMIN'), validate({ params: idParamSchema, body: updateServiceSchema }), controller.update);
router.put(
  '/:id/professionals',
  authorize('ADMIN'),
  validate({ params: idParamSchema, body: setServiceProfessionalsSchema }),
  controller.setProfessionals
);

export default router;
