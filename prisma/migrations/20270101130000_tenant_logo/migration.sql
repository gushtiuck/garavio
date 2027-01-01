-- Logotipo da empresa, comum a todas as oficinas. A null, mostra-se o da Garavio.
ALTER TABLE "tenants" ADD COLUMN "logo_id" UUID;
CREATE UNIQUE INDEX "tenants_logo_id_key" ON "tenants"("logo_id");
