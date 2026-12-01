# Etapa 8 — Financeiro

## O que foi feito
- **Cobrança automática:** ao concluir um atendimento, é criado um `Payment` *Pendente* (mesma transação) com o preço do agendamento.
- **Lançamentos (`PaymentEntry`):** recebimentos (`RECEIPT`) e estornos (`REFUND`). Nunca são editados nem apagados; erro se corrige com outro lançamento.
- **Status do pagamento:** `PENDING`, `PARTIAL`, `PAID`, `REFUNDED`, sempre calculado a partir dos lançamentos.
- **Despesas:** CRUD parcial; "anular" (com motivo) em vez de apagar.
- **Resumo financeiro:** receita, estornos, despesas, lucro estimado, a receber, por forma de pagamento e despesas por categoria.

## Conceitos novos
- **Centavos:** todo cálculo é feito em inteiros (`utils/money.js`) para evitar erros como 0,1 + 0,2 = 0,30000000000000004.
- **Idempotência:** o cliente envia uma `idempotencyKey`; repetir a mesma requisição (duplo clique, retry) não cria um segundo lançamento (resposta 200 com `duplicate: true`).
- **Lock de linha:** `SELECT ... FOR UPDATE` no pagamento impede que dois recebimentos simultâneos ultrapassem o valor devido.
- **Regime de caixa:** a receita conta quando o dinheiro entra. "A receber" não é receita.

## Rotas
| Método | Rota | Quem |
|---|---|---|
| GET | `/payments`, `/payments/:id` | ADMIN (todos), CLIENT (só os seus) |
| POST | `/payments` | ADMIN (para atendimentos concluídos antes da Etapa 8) |
| POST | `/payments/:id/entries` | ADMIN |
| GET | `/finance/summary?from&to`, `/finance/entries` | ADMIN |
| GET/POST | `/expenses` | ADMIN |
| GET/PATCH | `/expenses/:id` | ADMIN |
| POST | `/expenses/:id/void` | ADMIN |

Profissionais não têm acesso ao financeiro. Não existem rotas de edição/exclusão de lançamentos.

## Regras
- Recebimento não pode ultrapassar o que falta; estorno não pode passar do líquido recebido.
- Valor > 0, no máximo 2 casas decimais; data do lançamento não pode ser futura.
- Cliente não vê `note` nem `createdBy` dos lançamentos.
- Tudo filtrado por `companyId` do token (outra empresa → 404).

## Como aplicar
```
cd backend
npm install
npx prisma migrate dev --name finance
npm test
```

## Limitações
- Sem gateway de pagamento real (campo `gatewayReference` reservado).
- Sem relatórios CSV/gráficos (Etapa 9).
- Testes de integração escritos, **ainda não executados** (ambiente sem rede/banco). Apenas `node --check` e verificação em Node puro de `money.js` e `period.js` foram rodados.
