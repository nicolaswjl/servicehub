// O Express 4 não captura erros de funções async sozinho.
// Este "embrulho" envia qualquer erro para o errorHandler.
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
