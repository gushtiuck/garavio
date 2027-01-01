-- Leitura de documentos pela Google Gemini, por oficina. A chave da API não é guardada na base de dados.
CREATE TABLE "gemini_settings" (
    "workshop_id" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "model" TEXT NOT NULL DEFAULT 'gemini-3.8-flash',
    "timeout_seconds" INTEGER NOT NULL DEFAULT 45,
    "daily_limit" INTEGER NOT NULL DEFAULT 200,
    "usage_day" TEXT NOT NULL DEFAULT '',
    "usage_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "gemini_settings_pkey" PRIMARY KEY ("workshop_id")
);

ALTER TABLE "gemini_settings" ADD CONSTRAINT "gemini_settings_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
