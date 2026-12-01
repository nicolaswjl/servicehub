import { Router } from 'express';
import * as controller from '../controllers/financeController.js';
import { validate } from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { idParamSchema } from '../validators/users.js';
import { createPaymentSchema, paymentEntrySchema, listPaymentsQuerySchema } from '../validators/finance.js';

const router = Router();

router.use(authenticate);

// Consulta: administrador (todos) e cliente (só os próprios). Profissional NÃO acessa o financeiro.
router.get('/', authorize('ADMIN', 'CLIENT'), validate({ query: listPaymentsQuerySchema }), controller.listPayments);
router.get('/:id', authorize('ADMIN', 'CLIENT'), validate({ params: idParamSchema }), controller.getPayment);

// Lançamentos: somente administrador. Não existe rota para editar ou apagar lançamentos (de propósito).
router.post('/', authorize('ADMIN'), validate({ body: createPaymentSchema }), controller.createPayment);
router.post('/:id/entries', authorize('ADMIN'), validate({ params: idParamSchema, body: paymentEntrySchema }), controller.registerEntry);

export default router;
