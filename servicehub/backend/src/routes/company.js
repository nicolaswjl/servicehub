import { Router } from 'express';
import * as controller from '../controllers/scheduleController.js';
import { validate } from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import { authorize } from '../middlewares/authorize.js';
import { updateCompanySchema } from '../validators/schedule.js';

const router = Router();

router.use(authenticate, authorize('ADMIN'));

router.get('/', controller.getCompany);
router.patch('/', validate({ body: updateCompanySchema }), controller.updateCompany);

export default router;
