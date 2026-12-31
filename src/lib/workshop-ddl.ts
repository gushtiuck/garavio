export const WORKSHOP_SCHEMA_VERSION = "4";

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
      customer_id uuid NOT NULL REFERENCES ${s}.customers(id),
      vehicle_id uuid NOT NULL REFERENCES ${s}.vehicles(id),
      status text NOT NULL DEFAULT 'aberta',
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
    `CREATE UNIQUE INDEX IF NOT EXISTS work_orders_number_uidx ON ${s}.work_orders (number)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS work_orders_quote_uidx
      ON ${s}.work_orders (quote_id) WHERE quote_id IS NOT NULL`,
    `CREATE TABLE IF NOT EXISTS ${s}.work_order_services (
      id uuid PRIMARY KEY,
      work_order_id uuid NOT NULL REFERENCES ${s}.work_orders(id) ON DELETE CASCADE,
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
  ];
}
