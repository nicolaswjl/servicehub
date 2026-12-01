import { Router } from 'express';
import * as controller from '../controllers/financeController.js';
import { validate } from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { idParamSchema } from '../validators/users.js';
import { createExpenseSchema, updateExpenseSchema, voidExpenseSchema, listExpensesQuerySchema } from '../validators/finance.js';

const router = Router();

// Despesas: somente administrador. Não existe exclusão: só "anular".
router.use(authenticate, authorize('ADMIN'));

router.get('/', validate({ query: listExpensesQuerySchema }), controller.listExpenses);
router.post('/', validate({ body: createExpenseSchema }), controller.createExpense);
router.get('/:id', validate({ params: idParamSchema }), controller.getExpense);
router.patch('/:id', validate({ params: idParamSchema, body: updateExpenseSchema }), controller.updateExpense);
router.post('/:id/void', validate({ params: idParamSchema, body: voidExpenseSchema }), controller.voidExpense);

export default router;
