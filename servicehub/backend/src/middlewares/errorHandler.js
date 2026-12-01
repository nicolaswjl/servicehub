import { AppError } from '../utils/AppError.js';

// Tratamento centralizado de erros: nunca devolvemos detalhes internos ao cliente.
// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ message: err.message });
  }
  // Rede de segurança: violação de unicidade do banco que não foi tratada no serviço.
  if (err.code === 'P2002') {
    return res.status(409).json({ message: 'Registro duplicado' });
  }
  // Rede de segurança: a restrição de exclusão do PostgreSQL barrou um conflito de horário.
  if (String(err.message).includes('appointment_no_overlap') || err.meta?.code === '23P01') {
    return res.status(409).json({ message: 'Este horário já está ocupado' });
  }
  // Erros do leitor de corpo (body-parser): JSON malformado, corpo grande demais etc.
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ message: 'JSON inválido' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ message: 'Corpo da requisição grande demais' });
  }
  console.error(err);
  res.status(500).json({ message: 'Erro interno do servidor' });
}
