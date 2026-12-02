-- This is an empty migration.
-- Restrição de exclusão: o PostgreSQL recusa dois agendamentos "vivos" do MESMO
-- profissional com períodos que se sobrepõem. É a última linha de defesa: a regra
-- principal é verificada no código (com trava de linha), e isto garante que nenhum
-- bug ou acesso direto ao banco consiga gravar um conflito.
--
-- Cancelados e "não compareceu" liberam o horário, por isso ficam fora da regra.
-- O intervalo é [início, fim): um agendamento pode começar exatamente quando outro termina.
--
-- COMO APLICAR (uma vez, junto da migration das tabelas de agendamento):
--   1. cd backend && npx prisma migrate dev --name appointments --create-only
--   2. Abra o arquivo prisma/migrations/<data>_appointments/migration.sql
--      e cole este conteúdo no FINAL dele.
--   3. npx prisma migrate dev

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "Appointment"
  ADD CONSTRAINT appointment_no_overlap
  EXCLUDE USING gist (
    "professionalId" WITH =,
    tsrange("startsAt", "endsAt", '[)') WITH &&
  )
  WHERE ("status" NOT IN ('CANCELLED', 'NO_SHOW'));
