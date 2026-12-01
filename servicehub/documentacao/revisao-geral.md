# Revisão geral (após a Etapa 9)

## Como foi feita
Reanálise do projeto com ferramentas que existem neste ambiente (que **não** tem rede, então sem `npm install`):
- **PostgreSQL 16 real** (local, temporário): validei a restrição de exclusão `appointment_no_overlap` e as consultas SQL cruas do dashboard (agrupamento por dia no fuso da empresa).
- **Zod real**: executei os validadores de finanças e relatórios com entradas válidas e inválidas.
- **Verificador de tipos do TypeScript** em modo "checkJs": procura nomes não definidos e imports sem uso em todo o código.
- Um mini-substituto do Vitest só para rodar os testes unitários puros.
- Checagem automática do `schema.prisma` (toda relação tem o lado oposto; chaves existem).
- Checagem automática de que as 69 rotas documentadas no Swagger batem com as rotas reais.

## Resultado das verificações
| Verificação | Resultado |
|---|---|
| Restrição anti-sobreposição no PostgreSQL | Recusa sobreposição, aceita horários encostados, libera após cancelar |
| SQL cru do dashboard | Dia calculado no fuso certo (02:30 UTC vira dia anterior em São Paulo) |
| Validadores Zod (finanças/relatórios) | Sem falhas |
| Nomes não definidos no código | Nenhum |
| Testes unitários (schedule, flow, money, csv) | 31 de 31 passaram |
| Testes de integração (banco + API) | **NÃO executados** (faltam as dependências npm) |

## Problemas encontrados e corrigidos
1. **Refresh token com corrida:** duas requisições simultâneas com o mesmo token podiam gerar duas sessões novas. Agora o token é "reivindicado" de forma atômica (só uma vence). Teste de concorrência adicionado.
2. **Profissional desativado continuava agendável:** desativar o usuário não desativava o cadastro de profissional. Agora ativar/desativar o usuário sincroniza o cadastro (profissional e cliente). Teste adicionado.
3. **Corpo de requisição grande demais** respondia 500; agora responde 413.
4. **Swagger** estava na stack e não existia: agora `/docs` e `/openapi.json` (69 rotas, com quem pode acessar cada uma).
5. **Encerramento limpo** do servidor (SIGTERM/SIGINT fecham conexões e o banco).
6. Imports sem uso removidos de testes.
7. **Limite de 10 agendamentos em aberto por cliente** (evita uma conta ocupar a agenda inteira). Teste adicionado.
8. **`TRUST_PROXY`** (variável opcional) para o limite de tentativas ver o IP real atrás de proxy no deploy.

## Segunda revisão (após a Etapa 10)
9. **Faltava trocar senha.** Novos: `POST /auth/change-password` (exige a senha atual, encerra as outras sessões e devolve tokens novos) e `POST /users/:id/reset-password` (administrador define nova senha para outro usuário). Auditados como `CREDENTIALS_CHANGED`/`CREDENTIALS_RESET`, sem gravar senha. Testes adicionados.
10. **Banco do PostgreSQL** no `docker-compose.yml` agora só aceita conexões da sua máquina (`127.0.0.1`), não da rede.
11. **Banco de teste separado** opcional (`.env.test`), carregado automaticamente pelos testes.

## Limitações conhecidas (honestas)
- O Swagger descreve rotas, perfis e parâmetros de caminho, mas o corpo das requisições está como "objeto" genérico (sem o esquema de cada campo).
- O frontend ainda não tem telas.
- Nada que depende de Prisma/Express/supertest foi executado aqui.
