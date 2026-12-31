export const WORKSHOP_SCHEMA_VERSION = "2";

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
  ];
}
