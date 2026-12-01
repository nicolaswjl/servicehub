# Etapa 10 — Notificações e auditoria

## O que foi feito
**Notificações dentro do sistema** (o "sino" do painel). Cada notificação pertence a um único usuário e é criada **na mesma transação** da ação: se a ação falhar e for desfeita, o aviso some junto (nunca avisamos de algo que não aconteceu).

| Evento | Quem é avisado (o autor da ação nunca é avisado dele mesmo) |
|---|---|
| Agendamento criado / confirmado / cancelado / remarcado | cliente e profissional (na remarcação, também o profissional anterior) |
| Atendimento concluído / falta registrada | cliente |
| Recebimento / estorno lançado | cliente (se tiver conta) |
| Atendimento iniciado | ninguém |

Os avisos **não incluem** motivo de cancelamento nem observações do profissional (podem ser vistos por outra pessoa).

**Rotas** (qualquer usuário logado, sempre só as próprias):
- `GET /notifications?unread=true&page&pageSize` (devolve também `unread`, o total de não lidas)
- `GET /notifications/unread-count`
- `POST /notifications/:id/read` (idempotente: repetir não muda a data da primeira leitura)
- `POST /notifications/read-all`

**Consulta da auditoria** (só administrador, somente leitura): `GET /audit-logs` com filtros `action`, `entity`, `entityId`, `actorId`, `from`, `to`, paginação e ordem. Não existe rota para editar ou apagar registros.

**Novos eventos de auditoria:** `USER_LOGIN`, `LOGIN_FAILED` (motivo, nunca a senha digitada) e `SESSION_REUSE_DETECTED` (reuso de refresh token: todas as sessões foram encerradas).

## Conceitos novos
- **Notificação ≠ auditoria.** Auditoria é o registro permanente de "quem fez o quê" para o administrador investigar. Notificação é um aviso para uma pessoa, que ela marca como lido.
- **Efeito dentro da transação:** ao criar o aviso com o `tx` da operação principal, tudo é gravado ou desfeito junto.
- **Defesa em profundidade:** a auditoria remove campos proibidos (senha, hash, token) ao gravar **e** ao ler.

## Como aplicar
```
cd backend
npm install            # instala também o swagger-ui-express (adicionado na revisão)
npx prisma migrate dev --name notifications
npm test
```

## Limitações
- Sem e-mail, SMS ou WhatsApp, e **sem lembretes automáticos** (ex.: "seu atendimento é amanhã"): isso exigiria uma tarefa agendada rodando o tempo todo. Fica como melhoria futura.
- Sem notificação em tempo real (o front consulta `unread-count` de tempos em tempos).
- Notificações antigas não são apagadas automaticamente.
- Testes de integração escritos, **não executados** (ambiente sem rede/banco). Rodaram de verdade apenas: `node --check`, os testes unitários puros (schedule, flow, money, csv: 32 de 32), a checagem do schema e os validadores Zod.
