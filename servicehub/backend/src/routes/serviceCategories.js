import { Router } from 'express';
import * as controller from '../controllers/serviceController.js';
import { validate } from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { idParamSchema } from '../validators/users.js';
import { createCategorySchema, updateCategorySchema, listCategoriesQuerySchema } from '../validators/services.js';

const router = Router();

router.use(authenticate);

// Todos consultam (não administradores só veem categorias ativas).
router.get('/', validate({ query: listCategoriesQuerySchema }), controller.listCategories);

// Somente administrador cria e edita.
router.post('/', authorize('ADMIN'), validate({ body: createCategorySchema }), controller.createCategory);
router.patch('/:id', authorize('ADMIN'), validate({ params: idParamSchema, body: updateCategorySchema }), controller.updateCategory);

export default router;
