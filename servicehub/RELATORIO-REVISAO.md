# Relatório de revisão — ServiceHub (etapa 10 → etapa 11)

## 1. Diagnóstico da "tela branca"
**Causa:** não era um erro. O frontend do ZIP ainda era a **tela provisória da Etapa 2**: `App.jsx` só chamava `/health/db` e mostrava
"API e banco de dados conectados". Não existiam Login, Dashboard, `AuthContext`, `ProtectedRoute`, `AppLayout` nem as páginas.
O backend (etapas 3–10) estava completo, mas nenhuma tela o usava.

## 2. Problemas encontrados
| # | Problema | Situação |
|---|---|---|
| 1 | Frontend inexistente (só tela provisória) | **Corrigido**: frontend completo (seção 3) |
| 2 | ZIP continha `node_modules` do Windows (binários que não funcionam em outro sistema) | Removido do ZIP novo |
| 3 | README mandava `prisma migrate dev --name init` (cria migration duplicada) e dizia que a migration de agendamentos era um passo manual, mas ela já estava no repositório | README corrigido (`migrate deploy`) |
| 4 | Endereços do guia estavam errados: backend é `:3333` e o Swagger é `/docs` (não `:3000` e `/api/docs`) | Guia novo com os endereços reais |
| 5 | `.env` usam a senha e o `JWT_SECRET` de exemplo | Pendente (aceitável em desenvolvimento; trocar antes de publicar) |
| 6 | Não existe rota DELETE para clientes/profissionais/serviços: o backend só **desativa** (`active:false`) | Mantido (é uma decisão correta: preserva histórico). A interface chama de "ativo/inativo" |
| 7 | Não existe endpoint "profissionais de um serviço" | Tela de serviço descobre isso consultando cada profissional (funciona; pode ficar lenta com centenas) |

Backend: não encontrei bug que exigisse alteração. **Nenhum arquivo do backend foi modificado.** A migration `appointment_no_overlap` é igual ao SQL manual
e usa os nomes de coluna reais da tabela `Appointment` (`professionalId`, `startsAt`, `endsAt`, `status`).

## 3. O que foi construído (frontend)
- Autenticação: login por empresa, cadastro de empresa/cliente, logout, **renovação automática do token com trava** (o backend revoga TODAS as sessões se um refresh token for reutilizado, então só existe uma renovação por vez, inclusive entre abas).
- `AuthContext`, `ProtectedRoute` (por perfil), `AppLayout` (menu por perfil, contador de notificações, responsivo).
- Telas: Painel (admin com gráficos, profissional, cliente), Agendamentos (lista, filtros, detalhes, confirmar/iniciar/concluir/falta/cancelar/remarcar, observações internas, histórico), Novo agendamento (horários livres reais da API), Clientes, Profissionais (+ serviços, expediente, bloqueios, redefinir senha), Serviços (+ categorias, vínculo com profissionais), Financeiro (resumo, pagamentos com lançamentos idempotentes, lançamentos, despesas), Meus pagamentos, Relatórios (tela + CSV), Notificações, Auditoria, Minha conta (trocar senha, dados do cliente, configurações da empresa).
- Todas as telas usam a API real. Não há dados fictícios.

## 4. Testes
| Teste | Resultado |
|---|---|
| Sintaxe de todos os `.js` do backend (`node --check`) | OK |
| Backend: 36 testes unitários (schedule, flow, money, csv, tokens) | 36/36 passaram |
| Frontend: `vite build` | OK |
| Frontend: 14 testes (login, rotas protegidas por perfil, logout, renovação de token única, falha de renovação, agendamento do cliente, conflito 409, validação por campo, cadastro de cliente/serviço, lançamento de pagamento) com **API simulada** | 14/14 passaram |
| `prisma validate` / `prisma generate` | **NÃO executado** neste ambiente (sem acesso a `binaries.prisma.sh`) |
| Aplicar migrations no PostgreSQL | **NÃO executado** (mesmo motivo) |
| Backend: testes de integração (banco + API, ~12 arquivos) | **NÃO executados** (dependem de Prisma + PostgreSQL) |
| Frontend contra o backend real | **NÃO executado** (os testes do frontend usam API simulada) |
| Navegador real (console, visual, responsividade) | **NÃO verificado** |

## 5. Pendências
1. Rodar na sua máquina: `prisma generate`, `migrate deploy`, `npm.cmd test` (backend) e usar o sistema de ponta a ponta (veja `GUIA-WINDOWS.md`).
2. Trocar senha do banco e `JWT_SECRET` antes de qualquer deploy.
3. Backend: Swagger descreve o corpo das requisições como "objeto" genérico (limitação já documentada).
4. Frontend: os horários dos agendamentos aparecem no fuso do navegador; os horários livres (botões) aparecem no fuso da empresa. Iguais se você e a empresa estiverem no mesmo fuso (ex.: Brasília).
5. Gráficos aumentam o JavaScript (~690 kB); dá para dividir em partes depois (`import()` dinâmico).
