# Etapa 4: clientes e profissionais

## Modelo de dados

- **Client** (`companyId`, `userId?`, `name`, `email?`, `phone?`, `active`): pode existir sem conta de acesso (cadastrado pelo administrador) ou com conta (`userId` preenchido). `@@unique([companyId, email])`: o mesmo e-mail não repete na empresa, e vários clientes sem e-mail são permitidos.
- **Professional** (`companyId`, `userId` único, `specialty?`, `active`): sempre tem conta de acesso. Nome e e-mail ficam em `User`.
- Todo `User` com perfil CLIENT ou PROFESSIONAL tem o cadastro correspondente. Isso vale para cadastro público, criação por `/users` e troca de perfil. Na troca de perfil, o cadastro antigo é desativado (histórico preservado) e o novo é criado ou reativado.

## Endpoints

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/clients` | ADMIN | Lista com `page`, `pageSize`, `search` (nome, e-mail, telefone), `active` |
| POST | `/clients` | ADMIN | Cria cliente (nome obrigatório; e-mail e telefone opcionais) |
| GET | `/clients/:id` | ADMIN | Detalhe |
| PATCH | `/clients/:id` | ADMIN | Edita `name`, `email`, `phone`, `active` (`null` apaga e-mail/telefone) |
| GET | `/clients/me` | CLIENT | Próprio cadastro |
| PATCH | `/clients/me` | CLIENT | Edita só `name` e `phone` |
| GET | `/professionals` | qualquer logado | Admin: visão completa. Demais: só ativos, campos `id`, `name`, `specialty` |
| GET | `/professionals/:id` | qualquer logado | Mesma regra de visibilidade |
| GET | `/professionals/me` | PROFESSIONAL | Próprio cadastro |
| POST | `/professionals` | ADMIN | Cria conta + cadastro de profissional |
| PATCH | `/professionals/:id` | ADMIN | Edita `name`, `specialty`, `active` |

## Regras

- `companyId` vem sempre do token. Busca por id usa `id + companyId` (outra empresa responde 404).
- Desativar cliente ou profissional também desativa a conta de acesso e encerra as sessões abertas; reativar libera de novo.
- O e-mail de um cliente com conta não é editável pelo administrador (é o e-mail de login).
- Cliente comum não busca por e-mail de profissional (dado privado).
- Alterações geram auditoria (`CLIENT_CREATED`, `CLIENT_UPDATED`, `PROFESSIONAL_CREATED`, `PROFESSIONAL_UPDATED`).

## Pendências desta área (dependem de etapas futuras)
- **Histórico de agendamentos e financeiro do cliente:** entra nas Etapas 6 e 8.
- **Serviços que o profissional executa, horários, intervalos e bloqueios:** Etapas 5 e 6.
- **Indicadores individuais do profissional:** Etapa 7 e 9.
- Hoje não há "exclusão" de cliente ou profissional, só desativação (preserva histórico).

## Limitações conhecidas
- Se o administrador cadastrar um cliente com um e-mail e depois uma pessoa tentar se cadastrar sozinha com o mesmo e-mail, o cadastro público é recusado (409). Não vinculamos automaticamente porque ainda não há verificação de e-mail, e isso permitiria acessar dados de outra pessoa. O administrador pode resolver criando a conta pelo painel.
