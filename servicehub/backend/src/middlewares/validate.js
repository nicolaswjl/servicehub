// Valida body, params e query com Zod antes de chegar ao controller.
// Uso: validate({ body: schema, params: schema, query: schema })
export const validate = (schemas) => (req, res, next) => {
  const errors = [];

  for (const part of ['body', 'params', 'query']) {
    if (!schemas[part]) continue;
    const result = schemas[part].safeParse(req[part]);
    if (result.success) {
      // Guarda o valor já limpo (ex.: e-mail em minúsculas, números convertidos).
      Object.defineProperty(req, part, { value: result.data, writable: true, configurable: true });
    } else {
      for (const issue of result.error.issues) {
        errors.push({ campo: [part, ...issue.path].join('.'), mensagem: issue.message });
      }
    }
  }

  if (errors.length > 0) {
    return res.status(400).json({ message: 'Dados inválidos', errors });
  }
  next();
};
