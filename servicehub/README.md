# ServiceHub

Plataforma de gestão de serviços (clientes, profissionais, agendamentos, pagamentos e relatórios), multiempresa.
Projeto em desenvolvimento por etapas. **Etapa atual: 12 (nova interface: agenda, clientes, profissionais e financeiro).** Documentação de cada etapa em `documentacao/`.

> Executando no Windows 11 (PowerShell)? Leia o **`GUIA-WINDOWS.md`**. Os problemas encontrados e corrigidos na revisão estão em **`RELATORIO-REVISAO.md`**, e o que mudou na etapa 12 está em **`RELATORIO-ETAPA-12.md`**.

## Banco separado para testes (opcional, recomendado)
Os testes só apagam empresas com slug `test-...`, mas o ideal é não misturar com seus dados.
Copie `backend/.env.test.example` para `backend/.env.test` e siga os passos do arquivo; `npm test` passa a usar o banco de teste sozinho.

## Documentação da API (Swagger)
Com o backend rodando: http://localhost:3333/docs (interface) e http://localhost:3333/openapi.json (documento).
Faça login em `POST /auth/login`, copie o `accessToken` e use o botão **Authorize**.

## Requisitos
- Node.js 20 ou superior
- Docker e Docker Compose

## Primeira execução

```bash
# 1. Variáveis de ambiente (edite os valores, principalmente as senhas)
cp .env.example .env
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env

# 2. Banco PostgreSQL
docker compose up -d
docker compose ps          # deve mostrar "healthy"

# 3. Backend
cd backend
npm install
npx prisma generate
npx prisma migrate deploy            # aplica as migrations que já estão em prisma/migrations (NÃO cria migration nova)
npm run dev

# 4. Frontend (em outro terminal)
cd frontend
npm install
npm run dev
```

Acesse http://localhost:5173. Na primeira vez, clique em **Cadastre-se → Cadastrar empresa** para criar sua empresa e o primeiro administrador.

## Migration dos agendamentos

> **Já incluída** em `prisma/migrations/20261202001024_appointment_no_overlap/` (mesmo SQL de `prisma/manual/`). `migrate deploy` aplica sozinha; **não repita o passo manual abaixo** (ele fica só como explicação histórica).

A tabela `Appointment` precisa de uma restrição de exclusão do PostgreSQL que o Prisma não consegue gerar sozinho. Ela impede, dentro do próprio banco, dois agendamentos sobrepostos para o mesmo profissional.

```bash
cd backend
npx prisma migrate dev --name appointments --create-only   # cria a migration SEM aplicar
```

1. Abra `backend/prisma/migrations/<data>_appointments/migration.sql`.
2. Cole, no **final** dele, o conteúdo de `backend/prisma/manual/appointment_no_overlap.sql`.
3. Aplique:

```bash
npx prisma migrate dev
```

Os testes de `appointments.test.js` verificam se a restrição existe e funciona.

## Comandos do banco
| Ação | Comando |
|---|---|
| Iniciar | `docker compose up -d` |
| Parar (mantém os dados) | `docker compose down` |
| Ver status | `docker compose ps` |
| Ver logs | `docker compose logs -f db` |
| Criar/aplicar migration (dev) | `cd backend && npx prisma migrate dev --name <nome>` |
| Aplicar migrations (produção) | `cd backend && npx prisma migrate deploy` |
| Apagar também os dados (cuidado!) | `docker compose down -v` |

O volume `pgdata` preserva os dados ao reiniciar ou recriar o contêiner.
Dados de demonstração (seed) entram em etapa futura.

## Testes
```bash
cd backend
npm test
```

## Estrutura
```
servicehub/
├── backend/    API Node.js + Express + Prisma
├── frontend/   React + Vite
├── documentacao/
└── docker-compose.yml
```
