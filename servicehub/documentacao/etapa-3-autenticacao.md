# Etapa 3: autenticação, permissões e isolamento por empresa

## Endpoints

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| POST | `/auth/register-company` | público (limitado) | Cria empresa + primeiro ADMIN |
| POST | `/auth/register` | público (limitado) | Cadastro de cliente em uma empresa (`companySlug`); perfil sempre CLIENT |
| POST | `/auth/login` | público (10 tentativas / 15 min) | Retorna `accessToken` (15 min) e `refreshToken` (7 dias) |
| POST | `/auth/refresh` | público | Troca o refresh token por um novo par (rotação) |
| POST | `/auth/logout` | público | Revoga o refresh token enviado |
| GET | `/auth/me` | autenticado | Dados do usuário logado |
| GET | `/users` | ADMIN | Lista usuários da empresa (`page`, `pageSize`, `search`, `role`, `active`) |
| POST | `/users` | ADMIN | Cria usuário com perfil escolhido |
| GET | `/users/:id` | ADMIN | Detalhe de usuário da empresa |
| PATCH | `/users/:id` | ADMIN | Altera `name`, `role` ou `active` |

Rotas protegidas exigem o cabeçalho `Authorization: Bearer <accessToken>`.

## Decisões de segurança

- **Senha:** bcrypt (custo 10), mínimo de 8 caracteres com letra e número, máximo de 72 (limite do bcrypt).
- **Access token:** JWT HS256 de 15 min com `sub` (usuário), `companyId` e `role`. O middleware `authenticate` recarrega o usuário do banco: desativação e mudança de perfil valem na hora, e o perfil usado é o do banco.
- **Refresh token:** valor aleatório (não JWT); só o hash SHA-256 fica no banco (tabela `Session`). A cada uso ele é trocado. Se um token já usado for apresentado de novo, todas as sessões do usuário são encerradas.
- **Login:** mensagem única para qualquer falha e comparação bcrypt sempre executada (reduz enumeração de e-mails).
- **Isolamento por empresa:** o `companyId` vem sempre do token. Buscas por ID usam `id + companyId`; dado de outra empresa responde 404. Escritas usam `updateMany` com `companyId`.
- **Entrada:** Zod com `.strict()`; campos extras (como `role` ou `companyId`) geram 400.
- **Saída:** `publicUser` e `select` explícitos; `passwordHash` nunca sai.
- **Auditoria:** serviço-base grava ações de usuário e empresa e remove chaves proibidas (password, hash, token).

## Limitações conhecidas
- Rate limit em memória (vale para um processo só). Em produção com várias instâncias será necessário um armazenamento compartilhado.
- Recuperação de senha, edição dos próprios dados e troca de senha ainda não existem.
- O refresh token é devolvido no corpo da resposta; guardá-lo com segurança no front-end será tratado quando o login for integrado à interface.
