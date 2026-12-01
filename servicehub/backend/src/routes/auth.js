import { Router } from 'express';
import * as controller from '../controllers/authController.js';
import { validate } from '../middlewares/validate.js';
import { authenticate } from '../middlewares/authenticate.js';
import { loginLimiter, registerLimiter } from '../middlewares/rateLimiters.js';
import {
  registerCompanySchema,
  registerClientSchema,
  loginSchema,
  refreshSchema,
  changePasswordSchema,
} from '../validators/auth.js';

const router = Router();

router.post('/register-company', registerLimiter, validate({ body: registerCompanySchema }), controller.registerCompany);
router.post('/register', registerLimiter, validate({ body: registerClientSchema }), controller.registerClient);
router.post('/login', loginLimiter, validate({ body: loginSchema }), controller.login);
router.post('/refresh', validate({ body: refreshSchema }), controller.refresh);
router.post('/logout', validate({ body: refreshSchema }), controller.logout);
router.get('/me', authenticate, controller.me);
// Limitador de tentativas também aqui: impede adivinhar a senha atual com um token roubado.
router.post('/change-password', authenticate, loginLimiter, validate({ body: changePasswordSchema }), controller.changePassword);

export default router;
