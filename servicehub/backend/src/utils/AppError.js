// Erro "esperado" da aplicação (ex.: 404, 409). O errorHandler transforma em resposta HTTP.
export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
