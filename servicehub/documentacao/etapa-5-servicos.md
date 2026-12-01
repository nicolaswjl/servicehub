# Etapa 5: serviços, categorias e vínculo com profissionais

## Modelo de dados

- **ServiceCategory** (`companyId`, `name`, `active`): nome único por empresa.
- **Service** (`companyId`, `categoryId?`, `name`, `description?`, `price Decimal(12,2)`, `durationMinutes`, `imageUrl?`, `active`): nome único por empresa.
- **ProfessionalService** (`professionalId`, `serviceId`, `companyId`): tabela de ligação muitos-para-muitos, com chave primária composta.

O preço é `Decimal(12,2)` no banco e sai da API como texto com duas casas (`"49.90"`), para nunca sofrer erro de arredondamento de float. Quando existirem agendamentos (Etapa 6), o preço do momento será copiado para o agendamento.

## Endpoints

| Método | Rota | Acesso | Descrição |
|---|---|---|---|
| GET | `/service-categories` | logado | Admin: todas (filtro `active`). Demais: só ativas |
| POST | `/service-categories` | ADMIN | Cria categoria |
| PATCH | `/service-categories/:id` | ADMIN | Edita `name`, `active` |
| GET | `/services` | logado | `page`, `pageSize`, `search`, `categoryId`, `professionalId`, `active` (só admin filtra por status; demais veem só ativos) |
| GET | `/services/:id` | logado | Detalhe com categoria e profissionais habilitados |
| POST | `/services` | ADMIN | `name`, `price`, `durationMinutes` obrigatórios; `description`, `categoryId`, `imageUrl` opcionais |
| PATCH | `/services/:id` | ADMIN | Edita; `null` apaga descrição, categoria ou imagem; `active: false` desativa |
| PUT | `/services/:id/professionals` | ADMIN | Substitui a lista de profissionais habilitados (`professionalIds`) |
| GET | `/professionals/:id/services` | logado | Serviços de um profissional (não admin: só ativos) |
| PUT | `/professionals/:id/services` | ADMIN | Substitui os serviços do profissional (`serviceIds`) |
| GET | `/professionals/me/services` | PROFESSIONAL | Serviços que o profissional logado executa |

## Regras

- `price`: número de 0 a 99.999.999,99 com até 2 casas. `durationMinutes`: inteiro de 5 a 720.
- `imageUrl`: apenas `http://` ou `https://` (por enquanto só a URL; upload de arquivo fica como melhoria futura).
- Categoria usada num serviço precisa ser da mesma empresa e estar ativa. Manter um serviço numa categoria que depois foi desativada é permitido.
- Vínculos só aceitam profissionais e serviços da mesma empresa e **ativos**. Quem já está vinculado e foi desativado precisa ser removido da lista ao substituí-la.
- Desativar um serviço o esconde de não administradores, mas preserva o histórico. Não existe exclusão definitiva.
- Mudanças de preço, duração, nome e vínculos geram auditoria (preço antigo incluído).
- `companyId` vem sempre do token; recursos de outra empresa respondem 404.

## Limitações conhecidas
- O profissional não edita os próprios serviços (decisão do administrador).
- Desativar um serviço ainda não cancela agendamentos futuros dele; essa regra será tratada na Etapa 6.
- Imagem por URL externa: o sistema não verifica se a imagem existe.
