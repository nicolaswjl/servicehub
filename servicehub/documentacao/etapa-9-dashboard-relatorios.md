# Etapa 9 — Dashboard e relatórios (com CSV)

## O que foi feito
- `GET /dashboard?from&to` (ADMIN): painel da empresa no período (padrão: últimos 30 dias, máximo 366).
  - Atendimentos: total, por status, taxa de comparecimento, de cancelamento, de faltas, valor dos concluídos.
  - Clientes novos no período.
  - Finanças: recebido, estornos, receita, despesas, lucro estimado, a receber (mesmas regras da Etapa 8, regime de caixa).
  - Top 5 serviços e top 5 profissionais (por atendimentos concluídos).
  - Séries diárias para gráficos (Recharts, no front): `revenueByDay` e `appointmentsByDay`, no **fuso da empresa**.
- Relatórios (ADMIN), em JSON ou CSV (`?format=csv`):
  - `GET /reports/appointments` (filtros: status, professionalId, serviceId, clientId)
  - `GET /reports/payments` (filtros: type, method)
  - `GET /reports/expenses` (filtro: category; despesas anuladas ficam de fora)
- O profissional continua vendo os próprios números em `GET /professionals/:id/indicators` (Etapa 7).

## Conceitos novos
- **Agregação no banco:** `groupBy`/`aggregate` calculam no PostgreSQL, sem trazer milhares de linhas para o Node.
- **SQL cru (`$queryRaw`)** nas séries diárias: o Prisma não agrupa "por dia no fuso X". É uma *tagged template*: os valores `${...}` viram parâmetros (sem risco de SQL injection). As colunas guardam UTC sem fuso, por isso `AT TIME ZONE 'UTC'` e depois `AT TIME ZONE <fuso da empresa>`.
- **CSV para Excel brasileiro:** separador `;`, valores com vírgula decimal (`50,00`), BOM no início (acentos corretos), `\r\n`. Estornos saem negativos.
- **CSV injection:** textos que começam com `=`, `+`, `-` ou `@` poderiam virar fórmula no Excel. O texto recebe um `'` na frente.
- Cabeçalho `Content-Disposition: attachment` faz o navegador baixar o arquivo; `Cache-Control: no-store` evita guardar dado financeiro em cache.
- **Limite de linhas:** relatório acima de 10.000 linhas retorna 400 (peça um período menor).

## Como testar
```
cd backend
npm test
```
Manual (com a API rodando e o token de admin):
```
curl -H "Authorization: Bearer <token>" http://localhost:3000/dashboard
curl -H "Authorization: Bearer <token>" "http://localhost:3000/reports/payments?format=csv" -o pagamentos.csv
```
Datas com `+` no fuso precisam ser codificadas como `%2B` na URL; prefira `Z` (UTC).

## Limitações
- Sem tela ainda (o front não foi iniciado); o painel devolve só os dados.
- Sem exportação em PDF/Excel nativo, apenas CSV.
- Relatórios não são paginados (limite de 10.000 linhas).
- Os testes de integração foram escritos mas **não executados** (sem rede/banco no ambiente). Em especial, as consultas SQL cruas das séries diárias precisam ser validadas num PostgreSQL real.
