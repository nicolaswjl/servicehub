# ServiceHub

**Sistema web de gestão de serviços, clientes, profissionais e agendamentos.**

O ServiceHub é uma aplicação web desenvolvida para centralizar a administração de empresas que trabalham com serviços e atendimentos agendados. A proposta é facilitar o gerenciamento da rotina operacional, organizar os horários dos profissionais e reunir informações importantes em um único sistema.

O projeto utiliza uma arquitetura separada entre front-end e back-end, com API REST e banco de dados PostgreSQL.

## Funcionalidades

- **Autenticação e controle de acesso:** cadastro, login e gerenciamento de sessões.
- **Dashboard:** indicadores e visão geral da operação.
- **Clientes:** cadastro, consulta, pesquisa e gerenciamento.
- **Profissionais:** cadastro e gerenciamento de profissionais.
- **Serviços:** gerenciamento de serviços, preços, duração e associações.
- **Agendamentos:** criação, consulta, confirmação, início, conclusão e cancelamento.
- **Disponibilidade:** consulta de horários disponíveis e prevenção de conflitos.
- **Notificações:** acompanhamento e gerenciamento de notificações internas.
- **Auditoria:** consulta de registros de operações do sistema.
- **Interface responsiva:** navegação adaptada a diferentes tamanhos de tela.

## Tecnologias utilizadas

| Área | Tecnologias |
|---|---|
| Front-end | React, Vite, JavaScript e CSS |
| Back-end | Node.js e Express |
| Banco de dados | PostgreSQL |
| ORM | Prisma |
| Autenticação | JWT e bcrypt |
| Validação | Zod |
| API | REST e OpenAPI/Swagger |
| Infraestrutura | Docker e Docker Compose |
| Testes | Vitest e Supertest |

## Estrutura do projeto

```text
servicehub/
├── backend/
│   ├── prisma/
│   │   ├── migrations/
│   │   └── schema.prisma
│   ├── src/
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── middlewares/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── utils/
│   │   └── validators/
│   └── tests/
│
├── frontend/
│   └── src/
│       ├── components/
│       ├── context/
│       ├── hooks/
│       ├── pages/
│       ├── services/
│       ├── styles/
│       └── utils/
│
├── documentacao/
├── docker-compose.yml
├── GUIA-WINDOWS.md
└── README.md
```

## Como executar o projeto

### Pré-requisitos

- Node.js 20 ou superior.
- npm.
- Docker Desktop.
- Git.

### 1. Clone o repositório

```bash
git clone https://github.com/nicolaswjl/servicehub-etapa10-revisado.git
cd servicehub-etapa10-revisado
```

### 2. Configure as variáveis de ambiente

Na raiz do projeto:

```powershell
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

Configure as credenciais do PostgreSQL e os demais valores necessários nos arquivos `.env`.

**Importante:** nunca compartilhe arquivos `.env` com credenciais reais.

### 3. Inicie o banco de dados

```bash
docker compose up -d
```

Confira se o PostgreSQL está em execução:

```bash
docker compose ps
```

### 4. Configure o back-end

```bash
cd backend
npm install
npx prisma generate
npx prisma migrate deploy
npm run dev
```

A API ficará disponível em:

```text
http://localhost:3333
```

Documentação da API:

```text
http://localhost:3333/docs
```

### 5. Inicie o front-end

Abra outro terminal:

```bash
cd frontend
npm install
npm run dev
```

Acesse o endereço apresentado pelo Vite, normalmente:

```text
http://localhost:5173
```

Para instruções adicionais de configuração e execução no Windows, consulte o arquivo `GUIA-WINDOWS.md`.

## Segurança e arquitetura

O projeto utiliza práticas de desenvolvimento voltadas à segurança e à organização do código, incluindo:

- Senhas armazenadas com hash.
- Autenticação baseada em tokens.
- Controle de acesso por perfil.
- Validação de dados recebidos pela API.
- Proteção de rotas.
- Tratamento centralizado de erros.
- Registro de operações para auditoria.
- Separação entre controllers, services, routes e middlewares.
- Persistência de dados com PostgreSQL e Prisma.

## Próximas melhorias

O projeto continua em evolução. Entre os pontos que podem ser desenvolvidos estão:

- Expansão dos módulos financeiros e de relatórios na interface.
- Gestão visual de horários e bloqueios de disponibilidade.
- Melhorias na experiência de remarcação de agendamentos.
- Notificações em tempo real.
- Preparação e publicação em ambiente de produção.

## Objetivo do projeto

O ServiceHub também representa uma aplicação prática de conhecimentos de desenvolvimento web, integração entre sistemas, modelagem de banco de dados, autenticação, APIs REST, testes e organização de projetos.

---

**Desenvolvido por Nicolas Wilson Jesus Lopes**

[GitHub](https://github.com/nicolaswjl)
