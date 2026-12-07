# Como rodar o ServiceHub no Windows 11 (PowerShell)

Use sempre `npm.cmd` (e não `npm`) por causa da política de scripts do PowerShell.

## 0. Antes de tudo
1. Abra o **Docker Desktop** e espere ele ficar pronto (ícone da baleia estável).
2. Se o comando `docker` não for reconhecido numa janela nova:
```powershell
$env:Path += ";$env:LOCALAPPDATA\Programs\DockerDesktop\resources\bin"
```

## 1. Pasta do projeto e arquivos .env
Extraia o ZIP e entre na pasta `servicehub` (a que tem o `docker-compose.yml`):
```powershell
cd "C:\caminho\onde\extraiu\servicehub"
```
O ZIP não traz seus `.env` (têm senhas). Copie os da sua pasta antiga, ou crie a partir dos exemplos:
```powershell
Copy-Item .env.example .env
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```
Se criou a partir dos exemplos, edite as senhas: **`POSTGRES_PASSWORD` do `.env` da raiz e a senha dentro de `DATABASE_URL` do `backend\.env` precisam ser iguais**.

## 2. Banco de dados
```powershell
docker compose up -d
docker compose ps
```
Espere a coluna STATUS mostrar `healthy`.

## 3. Backend (janela 1)
```powershell
cd backend
npm.cmd install
npm.cmd exec -- prisma generate
npm.cmd exec -- prisma migrate deploy
npm.cmd run dev
```
- `migrate deploy` aplica as migrations que já existem e **não cria migration nova** (seguro de repetir).
- Se der erro dizendo que uma migration "foi modificada depois de aplicada" (banco de teste antigo), e você **não tem dados importantes**, zere o banco de desenvolvimento e repita: `docker compose down -v` → `docker compose up -d` → `npm.cmd exec -- prisma migrate deploy`.
- Deve aparecer `API rodando em http://localhost:3333`.

## 4. Frontend (janela 2)
```powershell
cd "C:\caminho\onde\extraiu\servicehub\frontend"
npm.cmd install
npm.cmd run dev
```

## 5. Usar
- Sistema: http://localhost:5173 → **Cadastre-se → Cadastrar empresa** (crie a empresa e o administrador; lembre o *identificador* da empresa, ele é usado no login).
- API: http://localhost:3333 — Swagger: http://localhost:3333/docs
- Primeiro uso sugerido (como administrador): Serviços → Novo serviço → Profissionais → Novo profissional → "Gerenciar" (serviços + expediente) → crie um cliente → Agendamentos → Novo.
- Para testar como cliente: saia, vá em Cadastre-se → "Sou cliente" com o identificador da empresa.

## 6. Testes
```powershell
cd backend
npm.cmd test          # integração: precisa do banco no ar (veja README sobre banco de teste separado)
cd ..\frontend
npm.cmd test          # 44 testes de tela (não precisa de banco)
```

## Atualizando de uma versão anterior (etapa 11 -> 12)
1. Extraia o ZIP novo numa pasta nova e copie seus três arquivos `.env` da pasta antiga (`.env`, `backend\.env`, `frontend\.env`).
2. **Não há migration nova nesta etapa** (o banco não muda). `prisma migrate deploy` continua seguro, mas não é obrigatório.
3. Rode `npm.cmd install` **nas duas pastas** (`backend` e `frontend`). O frontend ganhou duas dependências: `lucide-react` (ícones) e `@fontsource/inter` (fonte).
4. Suba o backend e o frontend normalmente. Páginas novas: **Agenda** (`/agenda`), e as telas de Clientes, Profissionais e Financeiro redesenhadas.
5. O backend ganhou endpoints novos (resumos, séries financeiras, histórico unificado), por isso **reinicie o backend** se ele já estava rodando. Eles aparecem no Swagger em http://localhost:3333/docs.

## Problemas comuns
- **Tela do login diz "Não foi possível falar com o servidor"**: backend fora do ar ou porta diferente de 3333 (confira `VITE_API_URL` em `frontend\.env`).
- **Erro de CORS**: abra o sistema por `http://localhost:5173` (não `127.0.0.1`), pois o backend só libera esse endereço (`FRONTEND_URL`).
- **Erro ao instalar o `bcrypt`**: use o Node 22 LTS.
- **Depois de mudar o `.env` do frontend**, pare e reinicie o `npm.cmd run dev`.
