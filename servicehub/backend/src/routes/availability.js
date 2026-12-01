import { Router } from 'express';
import * as controller from '../controllers/scheduleController.js';
import { validate } from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import { availabilityQuerySchema } from '../validators/schedule.js';

const router = Router();

// Horários livres: qualquer usuário logado pode consultar.
router.get('/', authenticate, validate({ query: availabilityQuerySchema }), controller.availability);

export default router;
