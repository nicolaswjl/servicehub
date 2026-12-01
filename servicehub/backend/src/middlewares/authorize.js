import { AppError } from '../utils/AppError.js';

// Deve ser usado DEPOIS de authenticate. Uso: authorize('ADMIN') ou authorize('ADMIN', 'PROFESSIONAL')
export const authorize =
  (...roles) =>
  (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return next(new AppError(403, 'Você não tem permissão para esta ação'));
    }
    next();
  };
