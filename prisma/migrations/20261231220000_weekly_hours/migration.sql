-- Horário por dia da semana. A null, a oficina usa o horário comum em todos os dias de serviço.
ALTER TABLE "workshop_settings" ADD COLUMN "weekly_hours" JSONB;
