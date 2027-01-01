-- Definições de interligação por oficina. Os segredos ficam cifrados.
CREATE TABLE "workshop_integrations" (
    "workshop_id" UUID NOT NULL,
    "smtp_host" TEXT,
    "smtp_port" INTEGER NOT NULL DEFAULT 587,
    "smtp_security" TEXT NOT NULL DEFAULT 'starttls',
    "smtp_user" TEXT,
    "smtp_password_encrypted" TEXT,
    "smtp_from" TEXT,
    "smtp_from_name" TEXT,
    "smtp_reply_to" TEXT,
    "webhook_secret_encrypted" TEXT,
    "webhook_outbound_url" TEXT,
    "billing_provider" TEXT NOT NULL DEFAULT 'nenhum',
    "billing_api_url" TEXT,
    "billing_company_id" TEXT,
    "billing_document_set_id" TEXT,
    "billing_client_id" TEXT,
    "billing_client_secret_encrypted" TEXT,
    "billing_username" TEXT,
    "billing_password_encrypted" TEXT,
    "billing_api_key_encrypted" TEXT,
    "billing_product_id" TEXT,
    "billing_parts_product_id" TEXT,
    "billing_tax_id" TEXT,
    "billing_language_id" TEXT,
    "billing_maturity_date_id" TEXT,
    "billing_payment_method_id" TEXT,
    "billing_country_id" TEXT NOT NULL DEFAULT '1',
    "billing_close_document" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workshop_integrations_pkey" PRIMARY KEY ("workshop_id")
);

ALTER TABLE "workshop_integrations" ADD CONSTRAINT "workshop_integrations_workshop_id_fkey" FOREIGN KEY ("workshop_id") REFERENCES "workshops"("id") ON DELETE CASCADE ON UPDATE CASCADE;
