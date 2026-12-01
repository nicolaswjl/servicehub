import { Router } from 'express';
import * as controller from '../controllers/appointmentController.js';
import { validate } from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { idParamSchema } from '../validators/users.js';
import {
  createAppointmentSchema,
  rescheduleAppointmentSchema,
  cancelAppointmentSchema,
  completeAppointmentSchema,
  professionalNotesSchema,
  listAppointmentsQuerySchema,
} from '../validators/appointments.js';

const router = Router();

router.use(authenticate);

// Lista/detalhe: cada perfil vê só o que lhe pertence (a regra está no serviço).
router.get('/', validate({ query: listAppointmentsQuerySchema }), controller.list);
router.get('/:id', validate({ params: idParamSchema }), controller.getById);

// Criar e remarcar: administrador (para qualquer cliente) ou cliente (para si mesmo).
router.post('/', authorize('ADMIN', 'CLIENT'), validate({ body: createAppointmentSchema }), controller.create);
router.post('/:id/reschedule', authorize('ADMIN', 'CLIENT'), validate({ params: idParamSchema, body: rescheduleAppointmentSchema }), controller.reschedule);

// Confirmar: administrador ou o profissional do agendamento.
router.post('/:id/confirm', authorize('ADMIN', 'PROFESSIONAL'), validate({ params: idParamSchema }), controller.confirm);

// Atendimento: administrador ou o profissional do agendamento.
router.post('/:id/start', authorize('ADMIN', 'PROFESSIONAL'), validate({ params: idParamSchema }), controller.start);
router.post('/:id/complete', authorize('ADMIN', 'PROFESSIONAL'), validate({ params: idParamSchema, body: completeAppointmentSchema }), controller.complete);
router.post('/:id/no-show', authorize('ADMIN', 'PROFESSIONAL'), validate({ params: idParamSchema }), controller.noShow);
router.put(
  '/:id/professional-notes',
  authorize('ADMIN', 'PROFESSIONAL'),
  validate({ params: idParamSchema, body: professionalNotesSchema }),
  controller.setProfessionalNotes
);

// Cancelar: os três perfis (cliente com antecedência mínima; profissional só os próprios).
router.post('/:id/cancel', validate({ params: idParamSchema, body: cancelAppointmentSchema }), controller.cancel);

export default router;
