-- O gemini-3.8-flash demorava até não responder; os modelos flash-lite leem o mesmo em segundos.
ALTER TABLE "gemini_settings" ALTER COLUMN "model" SET DEFAULT 'gemini-3.5-flash-lite';
ALTER TABLE "gemini_settings" ALTER COLUMN "timeout_seconds" SET DEFAULT 15;
-- Só muda quem ainda tem os valores por omissão anteriores.
UPDATE "gemini_settings" SET "model" = 'gemini-3.5-flash-lite', "timeout_seconds" = 15
WHERE "model" = 'gemini-3.8-flash' AND "timeout_seconds" = 45;
