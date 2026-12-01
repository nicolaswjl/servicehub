# Etapa 7: atendimento

## Fluxo de status

```
Agendado ──► Confirmado ──► Em andamento ──► Concluído
    │            │
    │            ├──► Não compareceu
    └────────────┴──► Cancelado
```

Qualquer transição fora deste desenho responde **409** com a mensagem `Não é possível passar de "X" para "Y"`. A tabela de transições fica em `src/utils/appointmentFlow.js` e todas as mudanças de status passam pelo mesmo caminho (`applyTransition`): trava do agendamento, verificação de acesso, verificação da transição, regras extras, gravação, histórico e auditoria.

Remarcar não é uma transição do fluxo: mantém o agendamento vivo e volta o status para Agendado (Etapa 6).

## Novos campos em `Appointment`

- `startedAt` e `completedAt`: horários **reais** do atendimento (diferentes do horário marcado).
- `professionalNotes`: observações internas do profissional. **Nunca aparecem para o cliente** (nem na lista, nem no detalhe), não vão para o histórico e não são gravadas na auditoria.

## Endpoints

| Método | Rota | Acesso | Regra |
|---|---|---|---|
| POST | `/appointments/:id/start` | ADMIN, PROFESSIONAL (dono) | Confirmado -> Em andamento. Só a partir de 60 min antes do horário marcado. Um profissional não pode ter dois atendimentos em andamento |
| POST | `/appointments/:id/complete` | ADMIN, PROFESSIONAL (dono) | Em andamento -> Concluído. Aceita `notes` (opcional, até 2000 caracteres) |
| POST | `/appointments/:id/no-show` | ADMIN, PROFESSIONAL (dono) | Confirmado -> Não compareceu. Só depois do horário marcado. Libera o horário |
| PUT | `/appointments/:id/professional-notes` | ADMIN, PROFESSIONAL (dono) | `notes` (texto vazio apaga). Só em atendimento em andamento ou concluído |
| GET | `/professionals/:id/indicators` | ADMIN (qualquer), PROFESSIONAL (só o próprio) | Indicadores do período |
| GET | `/professionals/me/indicators` | PROFESSIONAL | Indicadores do profissional logado |

Parâmetros dos indicadores: `from` e `to` (ISO com fuso, filtram pelo horário **marcado**). Padrão: últimos 30 dias até agora. Máximo de 366 dias.

## Indicadores devolvidos

- `total` e `byStatus` (contagem por status).
- `attendanceRate`: concluídos ÷ (concluídos + não compareceu), em %, com 1 casa. Cancelamentos **não** entram. `null` se não houver base.
- `cancellationRate`: cancelados ÷ total, em %. `null` se não houver agendamentos.
- `completedValue`: soma dos preços (da "foto" gravada no agendamento) dos atendimentos **concluídos**. **Não é receita recebida**: o pagamento só passa a existir na Etapa 8.
- `avgActualDurationMinutes`: média entre início e fim reais (até os 5000 atendimentos concluídos mais recentes do período). `null` se não houver.
- `topServices`: até 5 serviços mais concluídos.

## Decisões e pontos em aberto

- **Associação com pagamento:** fica para a Etapa 8. A proposta é que só atendimentos **Concluídos** possam receber pagamento.
- **Marcar falta** só vale para agendamentos **Confirmados** (como no planejamento). Um agendamento que nunca foi confirmado e passou do horário pode ser cancelado, ou confirmado e depois marcado como falta, mas a confirmação exige horário futuro. Se isso incomodar na prática, podemos permitir falta direto a partir de Agendado.
- **Início tardio:** não há limite máximo para iniciar (só o limite de antecedência de 60 minutos). Um agendamento Confirmado antigo ainda pode ser iniciado.
- **Indicadores gerais da empresa** (dashboard) ficam para a Etapa 9; aqui são só os individuais do profissional.
- Os indicadores são calculados no momento da consulta, direto das tabelas. Não há cache.
