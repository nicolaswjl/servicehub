import { Router } from 'express';
import * as controller from '../controllers/professionalController.js';
import * as serviceController from '../controllers/serviceController.js';
import * as scheduleController from '../controllers/scheduleController.js';
import * as indicatorController from '../controllers/indicatorController.js';
import {
  setWorkingHoursSchema,
  createBlockedSchema,
  listBlockedQuerySchema,
  blockedParamsSchema,
  indicatorQuerySchema,
} from '../validators/schedule.js';
import { setProfessionalServicesSchema } from '../validators/services.js';
import { validate } from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { idParamSchema } from '../validators/users.js';
import {
  createProfessionalSchema,
  updateProfessionalSchema,
  listProfessionalsQuerySchema,
} from '../validators/professionals.js';

const router = Router();

router.use(authenticate);

// O profissional consulta o próprio cadastro (antes de "/:id").
router.get('/me', authorize('PROFESSIONAL'), controller.getMine);
// Serviços que o profissional logado está habilitado a executar.
router.get('/me/services', authorize('PROFESSIONAL'), serviceController.listForMe);
// Indicadores individuais do profissional logado.
router.get('/me/indicators', authorize('PROFESSIONAL'), validate({ query: indicatorQuerySchema }), indicatorController.forMe);

// Resumo de todos os profissionais (cards da tela) e especialidades (filtro). Antes de "/:id".
router.get('/summary', authorize('ADMIN'), validate({ query: indicatorQuerySchema }), indicatorController.summary);
router.get('/specialties', controller.listSpecialties);

// Qualquer usuário logado consulta profissionais da própria empresa
// (o cliente precisa deles para agendar). O serviço decide o que cada perfil enxerga.
router.get('/', validate({ query: listProfessionalsQuerySchema }), controller.list);
router.get('/:id', validate({ params: idParamSchema }), controller.getById);
router.get('/:id/services', validate({ params: idParamSchema }), serviceController.listForProfessional);
router.put(
  '/:id/services',
  authorize('ADMIN'),
  validate({ params: idParamSchema, body: setProfessionalServicesSchema }),
  serviceController.setForProfessional
);

// Indicadores: administrador (qualquer profissional) ou o próprio profissional (a regra está no serviço).
router.get('/:id/indicators', validate({ params: idParamSchema, query: indicatorQuerySchema }), indicatorController.forProfessional);

// Expediente e bloqueios: administrador edita; administrador e o próprio profissional consultam.
router.get('/:id/working-hours', validate({ params: idParamSchema }), scheduleController.getWorkingHours);
router.put(
  '/:id/working-hours',
  authorize('ADMIN'),
  validate({ params: idParamSchema, body: setWorkingHoursSchema }),
  scheduleController.setWorkingHours
);
router.get('/:id/blocked-times', validate({ params: idParamSchema, query: listBlockedQuerySchema }), scheduleController.listBlocked);
router.post(
  '/:id/blocked-times',
  authorize('ADMIN'),
  validate({ params: idParamSchema, body: createBlockedSchema }),
  scheduleController.createBlocked
);
router.delete('/:id/blocked-times/:blockId', authorize('ADMIN'), validate({ params: blockedParamsSchema }), scheduleController.deleteBlocked);

// Cadastro e edição: somente administrador.
router.post('/', authorize('ADMIN'), validate({ body: createProfessionalSchema }), controller.create);
router.patch('/:id', authorize('ADMIN'), validate({ params: idParamSchema, body: updateProfessionalSchema }), controller.update);

export default router;
