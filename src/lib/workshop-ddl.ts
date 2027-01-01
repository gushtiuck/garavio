export const WORKSHOP_SCHEMA_VERSION = "22";

export const WORKSHOP_TABLES = [
  "customers",
  "vehicles",
  "vehicle_plate_history",
  "vehicle_ownership",
  "vehicle_mileage_history",
  "mechanics",
  "mechanic_availability",
  "mechanic_absences",
  "service_catalog",
  "appointments",
  "appointment_services",
  "work_schedules",
  "document_counters",
  "quotes",
  "quote_lines",
  "work_orders",
  "work_order_services",
  "work_order_parts",
  "work_order_photos",
  "work_order_damages",
  "work_order_events",
  "work_sessions",
  "service_time_estimates",
  "service_price_estimates",
  "vehicle_photos",
  "vehicle_identifications",
  "vehicle_recognition_results",
  "vehicle_data_lookups",
  "communication_templates",
  "communication_messages",
  "communication_outbox",
  "billing_documents",
  "billing_webhook_events",
  "integration_errors",
  "planning_suggestions",
  "smart_captures",
  "mechanic_findings",
] as const;

export function workshopOperationalStatements(schemaName: string) {
  const s = `"${schemaName}"`;
  return [
    `CREATE TABLE IF NOT EXISTS ${s}.customers (
      id uuid PRIMARY KEY,
      name text NOT NULL,
      nif text,
      phone text,
      mobile text,
      email text,
      address text,
      postal_code text,
      city text,
      notes text,
      operational_sms boolean NOT NULL DEFAULT false,
      operational_whatsapp boolean NOT NULL DEFAULT false,
      operational_telegram boolean NOT NULL DEFAULT false,
      operational_email boolean NOT NULL DEFAULT false,
      commercial_sms boolean NOT NULL DEFAULT false,
      commercial_whatsapp boolean NOT NULL DEFAULT false,
      commercial_telegram boolean NOT NULL DEFAULT false,
      commercial_email boolean NOT NULL DEFAULT false,
      operational_consent boolean NOT NULL DEFAULT false,
      operational_consent_at timestamptz,
      commercial_consent boolean NOT NULL DEFAULT false,
      commercial_consent_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS customers_nif_uidx
      ON ${s}.customers (nif) WHERE nif IS NOT NULL`,
    `CREATE INDEX IF NOT EXISTS customers_name_idx ON ${s}.customers (name)`,
    `CREATE TABLE IF NOT EXISTS ${s}.vehicles (
      id uuid PRIMARY KEY,
      plate text NOT NULL,
      plate_normalized text NOT NULL,
      vin text,
      brand text,
      model text,
      version text,
      engine text,
      engine_code text,
      fuel text,
      displacement_cc integer,
      power_kw integer,
      year integer,
      first_registration_date date,
      gearbox text,
      body text,
      color text,
      mileage integer,
      notes text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS vehicles_plate_uidx
      ON ${s}.vehicles (plate_normalized)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS vehicles_vin_uidx
      ON ${s}.vehicles (vin) WHERE vin IS NOT NULL`,
    `CREATE TABLE IF NOT EXISTS ${s}.vehicle_plate_history (
      id uuid PRIMARY KEY,
      vehicle_id uuid NOT NULL REFERENCES ${s}.vehicles(id) ON DELETE CASCADE,
      plate text NOT NULL,
      plate_normalized text NOT NULL,
      started_at timestamptz NOT NULL DEFAULT now(),
      ended_at timestamptz
    )`,
    `CREATE INDEX IF NOT EXISTS vehicle_plate_history_plate_idx
      ON ${s}.vehicle_plate_history (plate_normalized)`,
    `CREATE TABLE IF NOT EXISTS ${s}.vehicle_ownership (
      id uuid PRIMARY KEY,
      vehicle_id uuid NOT NULL REFERENCES ${s}.vehicles(id) ON DELETE CASCADE,
      customer_id uuid NOT NULL REFERENCES ${s}.customers(id),
      started_at timestamptz NOT NULL DEFAULT now(),
      ended_at timestamptz
    )`,
    `CREATE INDEX IF NOT EXISTS vehicle_ownership_customer_idx
      ON ${s}.vehicle_ownership (customer_id)`,
    `UPDATE ${s}.vehicle_ownership AS older
      SET ended_at = now()
      WHERE older.ended_at IS NULL
        AND EXISTS (
          SELECT 1 FROM ${s}.vehicle_ownership newer
          WHERE newer.vehicle_id = older.vehicle_id
            AND newer.ended_at IS NULL
            AND (newer.started_at, newer.id) > (older.started_at, older.id)
        )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS vehicle_ownership_current_uidx
      ON ${s}.vehicle_ownership (vehicle_id) WHERE ended_at IS NULL`,
    `CREATE TABLE IF NOT EXISTS ${s}.vehicle_mileage_history (
      id uuid PRIMARY KEY,
      vehicle_id uuid NOT NULL REFERENCES ${s}.vehicles(id) ON DELETE CASCADE,
      mileage integer NOT NULL,
      recorded_at timestamptz NOT NULL DEFAULT now(),
      notes text
    )`,
    `CREATE TABLE IF NOT EXISTS ${s}.mechanics (
      id uuid PRIMARY KEY,
      user_id uuid,
      name text NOT NULL,
      phone text,
      email text,
      notes text,
      active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS ${s}.mechanic_availability (
      id uuid PRIMARY KEY,
      mechanic_id uuid NOT NULL REFERENCES ${s}.mechanics(id) ON DELETE CASCADE,
      weekday integer NOT NULL CHECK (weekday BETWEEN 1 AND 7),
      start_time text NOT NULL,
      end_time text NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS ${s}.mechanic_absences (
      id uuid PRIMARY KEY,
      mechanic_id uuid NOT NULL REFERENCES ${s}.mechanics(id) ON DELETE CASCADE,
      kind text NOT NULL,
      starts_at timestamptz NOT NULL,
      ends_at timestamptz NOT NULL,
      notes text,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS ${s}.service_catalog (
      id uuid PRIMARY KEY,
      code text NOT NULL,
      name text NOT NULL,
      description text,
      default_duration_minutes integer NOT NULL,
      default_price_cents integer NOT NULL,
      vat_rate numeric(5,2) NOT NULL DEFAULT 23.00,
      active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS service_catalog_code_uidx
      ON ${s}.service_catalog (code)`,
    `CREATE TABLE IF NOT EXISTS ${s}.appointments (
      id uuid PRIMARY KEY,
      customer_id uuid NOT NULL REFERENCES ${s}.customers(id),
      vehicle_id uuid NOT NULL REFERENCES ${s}.vehicles(id),
      appointment_date date NOT NULL,
      period text NOT NULL CHECK (period IN ('manha', 'tarde')),
      preferred_mechanic_id uuid REFERENCES ${s}.mechanics(id),
      priority text NOT NULL DEFAULT 'normal',
      status text NOT NULL DEFAULT 'pendente',
      estimated_minutes integer NOT NULL DEFAULT 0,
      notes text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS appointments_date_period_idx
      ON ${s}.appointments (appointment_date, period)`,
    `CREATE INDEX IF NOT EXISTS appointments_vehicle_idx
      ON ${s}.appointments (vehicle_id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS appointments_vehicle_slot_uidx
      ON ${s}.appointments (vehicle_id, appointment_date, period)
      WHERE status IN ('pendente', 'confirmada', 'veiculo_recebido', 'em_execucao', 'aguarda_pecas')`,
    `CREATE TABLE IF NOT EXISTS ${s}.appointment_services (
      id uuid PRIMARY KEY,
      appointment_id uuid NOT NULL REFERENCES ${s}.appointments(id) ON DELETE CASCADE,
      service_id uuid REFERENCES ${s}.service_catalog(id),
      name text NOT NULL,
      duration_minutes integer NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS ${s}.work_schedules (
      id uuid PRIMARY KEY,
      appointment_id uuid REFERENCES ${s}.appointments(id) ON DELETE SET NULL,
      vehicle_id uuid NOT NULL REFERENCES ${s}.vehicles(id),
      mechanic_id uuid REFERENCES ${s}.mechanics(id),
      work_date date NOT NULL,
      period text NOT NULL CHECK (period IN ('manha', 'tarde')),
      title text NOT NULL,
      duration_minutes integer NOT NULL,
      status text NOT NULL DEFAULT 'planeado',
      notes text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS work_schedules_date_period_idx
      ON ${s}.work_schedules (work_date, period)`,
    `CREATE INDEX IF NOT EXISTS work_schedules_appointment_idx
      ON ${s}.work_schedules (appointment_id)`,
    `CREATE TABLE IF NOT EXISTS ${s}.document_counters (
      name text PRIMARY KEY,
      value integer NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS ${s}.quotes (
      id uuid PRIMARY KEY,
      number text NOT NULL,
      customer_id uuid NOT NULL REFERENCES ${s}.customers(id),
      vehicle_id uuid NOT NULL REFERENCES ${s}.vehicles(id),
      appointment_id uuid REFERENCES ${s}.appointments(id) ON DELETE SET NULL,
      quote_date date NOT NULL,
      valid_until date NOT NULL,
      status text NOT NULL DEFAULT 'rascunho',
      notes text,
      labor_cents integer NOT NULL DEFAULT 0,
      parts_cents integer NOT NULL DEFAULT 0,
      discount_cents integer NOT NULL DEFAULT 0,
      net_cents integer NOT NULL DEFAULT 0,
      vat_cents integer NOT NULL DEFAULT 0,
      total_cents integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS quotes_number_uidx ON ${s}.quotes (number)`,
    `CREATE INDEX IF NOT EXISTS quotes_customer_idx ON ${s}.quotes (customer_id)`,
    `CREATE TABLE IF NOT EXISTS ${s}.quote_lines (
      id uuid PRIMARY KEY,
      quote_id uuid NOT NULL REFERENCES ${s}.quotes(id) ON DELETE CASCADE,
      service_id uuid REFERENCES ${s}.service_catalog(id),
      description text NOT NULL,
      quantity numeric(10,2) NOT NULL DEFAULT 1,
      estimated_minutes integer NOT NULL DEFAULT 0,
      labor_cents integer NOT NULL DEFAULT 0,
      parts_description text,
      parts_cents integer NOT NULL DEFAULT 0,
      discount_cents integer NOT NULL DEFAULT 0,
      vat_rate numeric(5,2) NOT NULL DEFAULT 23.00,
      net_cents integer NOT NULL DEFAULT 0,
      vat_cents integer NOT NULL DEFAULT 0,
      total_cents integer NOT NULL DEFAULT 0,
      sort_order integer NOT NULL DEFAULT 0
    )`,
    `CREATE INDEX IF NOT EXISTS quote_lines_quote_idx ON ${s}.quote_lines (quote_id)`,
    `CREATE TABLE IF NOT EXISTS ${s}.work_orders (
      id uuid PRIMARY KEY,
      number text NOT NULL,
      quote_id uuid REFERENCES ${s}.quotes(id),
      appointment_id uuid REFERENCES ${s}.appointments(id) ON DELETE SET NULL,
      customer_id uuid NOT NULL REFERENCES ${s}.customers(id),
      vehicle_id uuid NOT NULL REFERENCES ${s}.vehicles(id),
      mechanic_id uuid REFERENCES ${s}.mechanics(id),
      status text NOT NULL DEFAULT 'aberta',
      notes text,
      damage_notes text,
      plate_confirmed boolean NOT NULL DEFAULT false,
      mileage_in integer,
      received_at timestamptz,
      promised_at timestamptz,
      completed_at timestamptz,
      labor_cents integer NOT NULL DEFAULT 0,
      parts_cents integer NOT NULL DEFAULT 0,
      discount_cents integer NOT NULL DEFAULT 0,
      net_cents integer NOT NULL DEFAULT 0,
      vat_cents integer NOT NULL DEFAULT 0,
      total_cents integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS work_orders_number_uidx ON ${s}.work_orders (number)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS work_orders_quote_uidx
      ON ${s}.work_orders (quote_id) WHERE quote_id IS NOT NULL`,
    `ALTER TABLE ${s}.work_orders ADD COLUMN IF NOT EXISTS appointment_id uuid REFERENCES ${s}.appointments(id) ON DELETE SET NULL`,
    `ALTER TABLE ${s}.work_orders ADD COLUMN IF NOT EXISTS mechanic_id uuid REFERENCES ${s}.mechanics(id)`,
    `ALTER TABLE ${s}.work_orders ADD COLUMN IF NOT EXISTS damage_notes text`,
    `ALTER TABLE ${s}.work_orders ADD COLUMN IF NOT EXISTS plate_confirmed boolean NOT NULL DEFAULT false`,
    `ALTER TABLE ${s}.work_orders ADD COLUMN IF NOT EXISTS mileage_in integer`,
    `ALTER TABLE ${s}.work_orders ADD COLUMN IF NOT EXISTS received_at timestamptz`,
    `ALTER TABLE ${s}.work_orders ADD COLUMN IF NOT EXISTS promised_at timestamptz`,
    `ALTER TABLE ${s}.work_orders ADD COLUMN IF NOT EXISTS completed_at timestamptz`,
    `ALTER TABLE ${s}.work_orders ADD COLUMN IF NOT EXISTS billing_validated_at timestamptz`,
    `ALTER TABLE ${s}.work_orders ADD COLUMN IF NOT EXISTS billing_validated_by uuid`,
    // As folhas já concluídas antes de existir a entrega, e sem marcação que a diga,
    // contam como entregues. Só na criação da coluna: depois, quem entrega é a oficina.
    `DO $$ BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = '${schemaName}' AND table_name = 'work_orders'
          AND column_name = 'delivered_at'
      ) THEN
        ALTER TABLE ${s}.work_orders ADD COLUMN delivered_at timestamptz;
        UPDATE ${s}.work_orders SET delivered_at = completed_at
        WHERE status = 'concluida' AND appointment_id IS NULL;
      END IF;
    END $$`,
    `CREATE TABLE IF NOT EXISTS ${s}.work_order_services (
      id uuid PRIMARY KEY,
      work_order_id uuid NOT NULL REFERENCES ${s}.work_orders(id) ON DELETE CASCADE,
      service_id uuid REFERENCES ${s}.service_catalog(id),
      description text NOT NULL,
      quantity numeric(10,2) NOT NULL DEFAULT 1,
      estimated_minutes integer NOT NULL DEFAULT 0,
      approved_minutes integer NOT NULL DEFAULT 0,
      actual_minutes integer NOT NULL DEFAULT 0,
      labor_cents integer NOT NULL DEFAULT 0,
      final_labor_cents integer,
      parts_description text,
      parts_cents integer NOT NULL DEFAULT 0,
      final_parts_cents integer,
      discount_cents integer NOT NULL DEFAULT 0,
      vat_rate numeric(5,2) NOT NULL DEFAULT 23.00,
      net_cents integer NOT NULL DEFAULT 0,
      vat_cents integer NOT NULL DEFAULT 0,
      total_cents integer NOT NULL DEFAULT 0,
      mechanic_id uuid REFERENCES ${s}.mechanics(id),
      status text NOT NULL DEFAULT 'pendente',
      sort_order integer NOT NULL DEFAULT 0
    )`,
    `ALTER TABLE ${s}.work_order_services ADD COLUMN IF NOT EXISTS approved_minutes integer NOT NULL DEFAULT 0`,
    `ALTER TABLE ${s}.work_order_services ADD COLUMN IF NOT EXISTS actual_minutes integer NOT NULL DEFAULT 0`,
    `ALTER TABLE ${s}.work_order_services ADD COLUMN IF NOT EXISTS final_labor_cents integer`,
    `ALTER TABLE ${s}.work_order_services ADD COLUMN IF NOT EXISTS final_parts_cents integer`,
    `ALTER TABLE ${s}.work_order_services ADD COLUMN IF NOT EXISTS mechanic_id uuid REFERENCES ${s}.mechanics(id)`,
    `ALTER TABLE ${s}.work_order_services ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pendente'`,
    `DO $$
     BEGIN
       IF NOT EXISTS (
         SELECT 1 FROM ${s}.schema_meta WHERE key = 'approved_minutes_backfill'
       ) THEN
         IF COALESCE((SELECT value FROM ${s}.schema_meta WHERE key = 'schema_version'), '0')::int < 19 THEN
           UPDATE ${s}.work_order_services
             SET approved_minutes = estimated_minutes
             WHERE approved_minutes = 0 AND estimated_minutes > 0;
         END IF;
         INSERT INTO ${s}.schema_meta (key, value)
           VALUES ('approved_minutes_backfill', '1')
           ON CONFLICT (key) DO NOTHING;
       END IF;
     END $$`,
    `CREATE TABLE IF NOT EXISTS ${s}.work_order_parts (
      id uuid PRIMARY KEY,
      work_order_id uuid NOT NULL REFERENCES ${s}.work_orders(id) ON DELETE CASCADE,
      description text NOT NULL,
      quantity numeric(10,2) NOT NULL DEFAULT 1,
      unit_cents integer NOT NULL DEFAULT 0,
      vat_rate numeric(5,2) NOT NULL DEFAULT 23.00,
      net_cents integer NOT NULL DEFAULT 0,
      vat_cents integer NOT NULL DEFAULT 0,
      total_cents integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS work_order_parts_order_idx ON ${s}.work_order_parts (work_order_id)`,
    `CREATE TABLE IF NOT EXISTS ${s}.work_order_photos (
      id uuid PRIMARY KEY,
      work_order_id uuid NOT NULL REFERENCES ${s}.work_orders(id) ON DELETE CASCADE,
      kind text NOT NULL,
      storage_key text NOT NULL,
      mime_type text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS work_order_photos_order_idx ON ${s}.work_order_photos (work_order_id)`,
    `CREATE TABLE IF NOT EXISTS ${s}.work_order_damages (
      id uuid PRIMARY KEY,
      work_order_id uuid NOT NULL REFERENCES ${s}.work_orders(id) ON DELETE CASCADE,
      description text NOT NULL,
      photo_id uuid REFERENCES ${s}.work_order_photos(id) ON DELETE SET NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE TABLE IF NOT EXISTS ${s}.work_order_events (
      id uuid PRIMARY KEY,
      work_order_id uuid NOT NULL REFERENCES ${s}.work_orders(id) ON DELETE CASCADE,
      user_id uuid,
      action text NOT NULL,
      details text,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS work_order_events_order_idx ON ${s}.work_order_events (work_order_id, created_at)`,
    `CREATE TABLE IF NOT EXISTS ${s}.work_sessions (
      id uuid PRIMARY KEY,
      work_order_service_id uuid NOT NULL REFERENCES ${s}.work_order_services(id) ON DELETE CASCADE,
      mechanic_id uuid NOT NULL REFERENCES ${s}.mechanics(id),
      started_at timestamptz NOT NULL,
      ended_at timestamptz,
      duration_seconds integer,
      status text NOT NULL DEFAULT 'em_curso'
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS work_sessions_open_mechanic_uidx
      ON ${s}.work_sessions (mechanic_id) WHERE status = 'em_curso'`,
    `UPDATE ${s}.work_sessions AS older
      SET status = 'pausada', ended_at = COALESCE(ended_at, now())
      WHERE older.status = 'em_curso'
        AND EXISTS (
          SELECT 1 FROM ${s}.work_sessions newer
          WHERE newer.work_order_service_id = older.work_order_service_id
            AND newer.status = 'em_curso'
            AND (newer.started_at, newer.id) > (older.started_at, older.id)
        )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS work_sessions_open_service_uidx
      ON ${s}.work_sessions (work_order_service_id) WHERE status = 'em_curso'`,
    `CREATE INDEX IF NOT EXISTS work_sessions_service_idx ON ${s}.work_sessions (work_order_service_id)`,
    `ALTER TABLE ${s}.work_order_services ADD COLUMN IF NOT EXISTS actual_seconds integer NOT NULL DEFAULT 0`,
    `ALTER TABLE ${s}.work_order_services ADD COLUMN IF NOT EXISTS estimate_excluded boolean NOT NULL DEFAULT false`,
    `CREATE TABLE IF NOT EXISTS ${s}.service_time_estimates (
      id uuid PRIMARY KEY,
      service_id uuid REFERENCES ${s}.service_catalog(id),
      vehicle_id uuid REFERENCES ${s}.vehicles(id),
      quote_id uuid REFERENCES ${s}.quotes(id) ON DELETE SET NULL,
      work_order_service_id uuid REFERENCES ${s}.work_order_services(id) ON DELETE SET NULL,
      suggested_minutes integer NOT NULL,
      chosen_minutes integer,
      actual_minutes integer,
      sample_count integer NOT NULL DEFAULT 0,
      hierarchy_level text NOT NULL,
      reliability text NOT NULL,
      provisional boolean NOT NULL DEFAULT true,
      algorithm_version text NOT NULL,
      history_json text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS service_time_estimates_service_idx
      ON ${s}.service_time_estimates (service_id, created_at)`,
    `CREATE TABLE IF NOT EXISTS ${s}.service_price_estimates (
      id uuid PRIMARY KEY,
      service_id uuid REFERENCES ${s}.service_catalog(id),
      vehicle_id uuid REFERENCES ${s}.vehicles(id),
      quote_id uuid REFERENCES ${s}.quotes(id) ON DELETE SET NULL,
      work_order_service_id uuid REFERENCES ${s}.work_order_services(id) ON DELETE SET NULL,
      suggested_labor_cents integer NOT NULL,
      suggested_parts_cents integer NOT NULL,
      suggested_net_cents integer NOT NULL,
      chosen_labor_cents integer,
      chosen_parts_cents integer,
      charged_labor_cents integer,
      charged_parts_cents integer,
      sample_count integer NOT NULL DEFAULT 0,
      hierarchy_level text NOT NULL,
      reliability text NOT NULL,
      provisional boolean NOT NULL DEFAULT true,
      algorithm_version text NOT NULL,
      history_json text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS service_price_estimates_service_idx
      ON ${s}.service_price_estimates (service_id, created_at)`,
    `CREATE TABLE IF NOT EXISTS ${s}.vehicle_identifications (
      id uuid PRIMARY KEY,
      created_by uuid,
      status text NOT NULL DEFAULT 'processada',
      photo_storage_key text,
      photo_mime_type text,
      ocr_text text,
      ocr_provider text,
      ocr_available boolean NOT NULL DEFAULT false,
      ocr_error text,
      suggested_plate text,
      suggested_plate_normalized text,
      suggested_plate_source text,
      suggested_plate_confidence numeric(5,4),
      suggested_vin text,
      suggested_vin_source text,
      matched_vehicle_id uuid REFERENCES ${s}.vehicles(id) ON DELETE SET NULL,
      internal_match_json text,
      external_lookup_status text NOT NULL DEFAULT 'nao_contratado',
      cache_key text,
      cache_expires_at timestamptz,
      confirmed_plate text,
      confirmed_vin text,
      confirmed_vehicle_id uuid REFERENCES ${s}.vehicles(id) ON DELETE SET NULL,
      field_origins_json text,
      notes text,
      visual_json text,
      photo_retention_until timestamptz,
      photo_purged_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `ALTER TABLE ${s}.vehicle_identifications ADD COLUMN IF NOT EXISTS visual_json text`,
    `ALTER TABLE ${s}.vehicle_identifications ADD COLUMN IF NOT EXISTS photo_retention_until timestamptz`,
    `ALTER TABLE ${s}.vehicle_identifications ADD COLUMN IF NOT EXISTS photo_purged_at timestamptz`,
    `CREATE INDEX IF NOT EXISTS vehicle_identifications_created_idx
      ON ${s}.vehicle_identifications (created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS vehicle_identifications_plate_idx
      ON ${s}.vehicle_identifications (suggested_plate_normalized)`,
    `CREATE INDEX IF NOT EXISTS vehicle_identifications_cache_idx
      ON ${s}.vehicle_identifications (cache_key, cache_expires_at)`,
    `CREATE TABLE IF NOT EXISTS ${s}.vehicle_photos (
      id uuid PRIMARY KEY,
      identification_id uuid REFERENCES ${s}.vehicle_identifications(id) ON DELETE CASCADE,
      vehicle_id uuid REFERENCES ${s}.vehicles(id) ON DELETE SET NULL,
      storage_key text NOT NULL,
      mime_type text NOT NULL,
      kind text NOT NULL DEFAULT 'identificacao',
      purged_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `ALTER TABLE ${s}.vehicle_photos ADD COLUMN IF NOT EXISTS purged_at timestamptz`,
    `CREATE INDEX IF NOT EXISTS vehicle_photos_identification_idx
      ON ${s}.vehicle_photos (identification_id)`,
    `CREATE INDEX IF NOT EXISTS vehicle_photos_vehicle_idx
      ON ${s}.vehicle_photos (vehicle_id)`,
    `CREATE TABLE IF NOT EXISTS ${s}.vehicle_recognition_results (
      id uuid PRIMARY KEY,
      identification_id uuid NOT NULL REFERENCES ${s}.vehicle_identifications(id) ON DELETE CASCADE,
      provider text NOT NULL,
      raw_text text,
      plates_json text,
      vin text,
      confidence numeric(5,4),
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS vehicle_recognition_results_identification_idx
      ON ${s}.vehicle_recognition_results (identification_id)`,
    `CREATE TABLE IF NOT EXISTS ${s}.vehicle_data_lookups (
      id uuid PRIMARY KEY,
      identification_id uuid REFERENCES ${s}.vehicle_identifications(id) ON DELETE SET NULL,
      query_kind text NOT NULL,
      query_normalized text NOT NULL,
      provider text NOT NULL,
      status text NOT NULL,
      vehicle_id uuid REFERENCES ${s}.vehicles(id) ON DELETE SET NULL,
      payload_json text,
      cached_until timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS vehicle_data_lookups_query_idx
      ON ${s}.vehicle_data_lookups (query_kind, query_normalized, created_at DESC)`,
    `CREATE TABLE IF NOT EXISTS ${s}.communication_templates (
      id uuid PRIMARY KEY,
      event_key text NOT NULL,
      channel text NOT NULL,
      purpose text NOT NULL DEFAULT 'operacional',
      name text NOT NULL,
      subject text,
      body text NOT NULL,
      active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS communication_templates_event_channel_uidx
      ON ${s}.communication_templates (event_key, channel, purpose)`,
    `CREATE TABLE IF NOT EXISTS ${s}.communication_messages (
      id uuid PRIMARY KEY,
      customer_id uuid REFERENCES ${s}.customers(id) ON DELETE SET NULL,
      event_key text NOT NULL,
      channel text NOT NULL,
      purpose text NOT NULL DEFAULT 'operacional',
      recipient text,
      template_id uuid REFERENCES ${s}.communication_templates(id) ON DELETE SET NULL,
      template_name text,
      subject text,
      body text NOT NULL,
      status text NOT NULL,
      provider text NOT NULL,
      external_id text,
      error text,
      attempts integer NOT NULL DEFAULT 0,
      max_attempts integer NOT NULL DEFAULT 3,
      next_attempt_at timestamptz,
      idempotency_key text NOT NULL,
      entity_type text,
      entity_id uuid,
      created_by uuid,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now(),
      sent_at timestamptz
    )`,
    `ALTER TABLE ${s}.communication_messages ADD COLUMN IF NOT EXISTS provider_payload text`,
    `CREATE UNIQUE INDEX IF NOT EXISTS communication_messages_idempotency_uidx
      ON ${s}.communication_messages (idempotency_key)`,
    `CREATE INDEX IF NOT EXISTS communication_messages_created_idx
      ON ${s}.communication_messages (created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS communication_messages_status_idx
      ON ${s}.communication_messages (status, next_attempt_at)`,
    `CREATE INDEX IF NOT EXISTS communication_messages_customer_idx
      ON ${s}.communication_messages (customer_id, created_at DESC)`,
    `CREATE TABLE IF NOT EXISTS ${s}.communication_outbox (
      id uuid PRIMARY KEY,
      idempotency_key text NOT NULL,
      payload_json text NOT NULL,
      status text NOT NULL DEFAULT 'pendente',
      error text,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS communication_outbox_idempotency_uidx
      ON ${s}.communication_outbox (idempotency_key)`,
    `CREATE INDEX IF NOT EXISTS communication_outbox_status_idx
      ON ${s}.communication_outbox (status, created_at)`,
    `UPDATE ${s}.communication_messages
      SET status = CASE
        WHEN status = 'pendente' THEN 'queued'
        WHEN status = 'enviada' THEN 'sent'
        WHEN status = 'falhou' AND next_attempt_at IS NOT NULL THEN 'retrying'
        WHEN status = 'falhou' THEN 'failed'
        WHEN status = 'indisponivel' THEN 'blocked'
        ELSE status
      END
      WHERE status IN ('pendente', 'enviada', 'falhou', 'indisponivel')`,
    `CREATE TABLE IF NOT EXISTS ${s}.billing_documents (
      id uuid PRIMARY KEY,
      work_order_id uuid NOT NULL REFERENCES ${s}.work_orders(id),
      customer_id uuid REFERENCES ${s}.customers(id) ON DELETE SET NULL,
      provider text NOT NULL,
      status text NOT NULL,
      external_id text,
      idempotency_key text NOT NULL,
      payload_json text NOT NULL,
      response_json text,
      error text,
      attempts integer NOT NULL DEFAULT 0,
      requested_by uuid,
      requested_at timestamptz NOT NULL DEFAULT now(),
      confirmed_at timestamptz,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS billing_documents_idempotency_uidx
      ON ${s}.billing_documents (idempotency_key)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS billing_documents_work_order_uidx
      ON ${s}.billing_documents (work_order_id)`,
    `CREATE INDEX IF NOT EXISTS billing_documents_status_idx
      ON ${s}.billing_documents (status, requested_at DESC)`,
    `ALTER TABLE ${s}.billing_documents ADD COLUMN IF NOT EXISTS invoice_number text`,
    `ALTER TABLE ${s}.billing_documents ADD COLUMN IF NOT EXISTS pdf_storage_key text`,
    `CREATE TABLE IF NOT EXISTS ${s}.billing_webhook_events (
      id uuid PRIMARY KEY,
      event_id text NOT NULL,
      event_type text NOT NULL,
      external_id text,
      payload_json text NOT NULL,
      status text NOT NULL,
      error text,
      processed_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS billing_webhook_events_event_uidx
      ON ${s}.billing_webhook_events (event_id)`,
    `CREATE TABLE IF NOT EXISTS ${s}.integration_errors (
      id uuid PRIMARY KEY,
      source text NOT NULL,
      entity_type text,
      entity_id uuid,
      message text NOT NULL,
      details_json text,
      resolved_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS integration_errors_created_idx
      ON ${s}.integration_errors (created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS work_orders_status_idx
      ON ${s}.work_orders (status, completed_at)`,
    `CREATE INDEX IF NOT EXISTS work_orders_received_idx
      ON ${s}.work_orders (received_at)`,
    `CREATE INDEX IF NOT EXISTS work_orders_promised_idx
      ON ${s}.work_orders (promised_at)`,
    `CREATE INDEX IF NOT EXISTS work_order_services_service_idx
      ON ${s}.work_order_services (service_id, status)`,
    `CREATE INDEX IF NOT EXISTS quotes_status_idx
      ON ${s}.quotes (status)`,
    `CREATE INDEX IF NOT EXISTS appointments_status_idx
      ON ${s}.appointments (status, appointment_date)`,
    `CREATE TABLE IF NOT EXISTS ${s}.planning_suggestions (
      id uuid PRIMARY KEY,
      fingerprint text NOT NULL,
      kind text NOT NULL,
      title text NOT NULL,
      details text NOT NULL,
      schedule_id uuid REFERENCES ${s}.work_schedules(id) ON DELETE CASCADE,
      work_order_id uuid REFERENCES ${s}.work_orders(id) ON DELETE SET NULL,
      suggested_date date,
      suggested_period text,
      suggested_mechanic_id uuid REFERENCES ${s}.mechanics(id) ON DELETE SET NULL,
      suggested_duration_minutes integer,
      status text NOT NULL DEFAULT 'pendente',
      decided_by uuid,
      decided_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE UNIQUE INDEX IF NOT EXISTS planning_suggestions_fingerprint_uidx
      ON ${s}.planning_suggestions (fingerprint)`,
    `CREATE INDEX IF NOT EXISTS planning_suggestions_status_idx
      ON ${s}.planning_suggestions (status, created_at DESC)`,
    `CREATE TABLE IF NOT EXISTS ${s}.smart_captures (
      id uuid PRIMARY KEY,
      created_by uuid,
      origin text NOT NULL,
      status text NOT NULL DEFAULT 'a_processar',
      content_hash text NOT NULL,
      storage_key text,
      mime_type text NOT NULL,
      document_type text NOT NULL DEFAULT 'desconhecido',
      provider text,
      notice text,
      extraction_json text,
      customer_id uuid REFERENCES ${s}.customers(id) ON DELETE SET NULL,
      vehicle_id uuid REFERENCES ${s}.vehicles(id) ON DELETE SET NULL,
      work_order_id uuid REFERENCES ${s}.work_orders(id) ON DELETE SET NULL,
      confirmed_by uuid,
      confirmed_at timestamptz,
      retention_until timestamptz,
      purged_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(),
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS smart_captures_created_idx
      ON ${s}.smart_captures (created_at DESC)`,
    `CREATE INDEX IF NOT EXISTS smart_captures_hash_idx
      ON ${s}.smart_captures (content_hash)`,
    `CREATE INDEX IF NOT EXISTS smart_captures_customer_idx
      ON ${s}.smart_captures (customer_id)`,
    `CREATE TABLE IF NOT EXISTS ${s}.mechanic_findings (
      id uuid PRIMARY KEY,
      appointment_id uuid NOT NULL REFERENCES ${s}.appointments(id) ON DELETE CASCADE,
      mechanic_id uuid REFERENCES ${s}.mechanics(id) ON DELETE SET NULL,
      created_by uuid,
      description text NOT NULL,
      resolved_at timestamptz,
      resolved_by uuid,
      created_at timestamptz NOT NULL DEFAULT now()
    )`,
    `CREATE INDEX IF NOT EXISTS mechanic_findings_appointment_idx
      ON ${s}.mechanic_findings (appointment_id)`,
    `CREATE INDEX IF NOT EXISTS mechanic_findings_open_idx
      ON ${s}.mechanic_findings (created_at) WHERE resolved_at IS NULL`,
    `ALTER TABLE ${s}.mechanic_findings ADD COLUMN IF NOT EXISTS vehicle_id uuid REFERENCES ${s}.vehicles(id) ON DELETE SET NULL`,
    `ALTER TABLE ${s}.mechanic_findings ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES ${s}.customers(id) ON DELETE SET NULL`,
    `ALTER TABLE ${s}.mechanic_findings ADD COLUMN IF NOT EXISTS work_order_id uuid REFERENCES ${s}.work_orders(id) ON DELETE SET NULL`,
    `ALTER TABLE ${s}.mechanic_findings ADD COLUMN IF NOT EXISTS decision text`,
    `ALTER TABLE ${s}.mechanic_findings ADD COLUMN IF NOT EXISTS decision_notes text`,
    `ALTER TABLE ${s}.mechanic_findings ADD COLUMN IF NOT EXISTS extra_service_id uuid`,
    `ALTER TABLE ${s}.mechanic_findings ADD COLUMN IF NOT EXISTS decided_at timestamptz`,
    `ALTER TABLE ${s}.mechanic_findings ADD COLUMN IF NOT EXISTS decided_by uuid`,
    `UPDATE ${s}.mechanic_findings f
       SET vehicle_id = a.vehicle_id, customer_id = a.customer_id
      FROM ${s}.appointments a
     WHERE f.appointment_id = a.id AND f.vehicle_id IS NULL`,
    `CREATE INDEX IF NOT EXISTS mechanic_findings_vehicle_idx
      ON ${s}.mechanic_findings (vehicle_id, created_at)`,
  ];
}
