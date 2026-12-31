import {
  WORKSHOP_SCHEMA_VERSION,
  WORKSHOP_TABLES,
  workshopOperationalStatements,
} from "./workshop-ddl";

const SCHEMA_PATTERN = /^ws_[a-f0-9]{32}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABLE_PATTERN = /^[a-z_]+$/;

type SqlClient = {
  $executeRawUnsafe: (query: string, ...values: unknown[]) => Promise<unknown>;
  $queryRawUnsafe: <T>(query: string, ...values: unknown[]) => Promise<T>;
};

const pendingEnsures = new Map<string, Promise<void>>();

export function schemaNameForWorkshop(workshopId: string) {
  const compact = workshopId.replaceAll("-", "").toLowerCase();
  const schemaName = `ws_${compact}`;
  assertSafeSchemaName(schemaName);
  return schemaName;
}

export function assertSafeSchemaName(schemaName: string) {
  if (!SCHEMA_PATTERN.test(schemaName)) {
    throw new Error("Nome de schema de oficina inválido.");
  }
}

export function assertWorkshopId(workshopId: string) {
  if (!UUID_PATTERN.test(workshopId)) {
    throw new Error("Identificador de oficina inválido.");
  }
}

export function workshopTable(schemaName: string, table: string) {
  assertSafeSchemaName(schemaName);
  if (!TABLE_PATTERN.test(table)) {
    throw new Error("Nome de tabela inválido.");
  }
  return `"${schemaName}".${table}`;
}

async function applyWorkshopSchema(
  db: SqlClient,
  workshopId: string,
  schemaName: string,
) {
  await db.$executeRawUnsafe(`CREATE SCHEMA IF NOT EXISTS "${schemaName}"`);
  await db.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS "${schemaName}".schema_meta (
      key text PRIMARY KEY,
      value text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )`,
  );

  const versionRows = await db.$queryRawUnsafe<{ value: string }[]>(
    `SELECT value FROM "${schemaName}".schema_meta WHERE key = 'schema_version'`,
  );
  if (versionRows[0]?.value === WORKSHOP_SCHEMA_VERSION) {
    const tableRows = await db.$queryRawUnsafe<{ table_name: string }[]>(
      `SELECT table_name
       FROM information_schema.tables
       WHERE table_schema = $1 AND table_type = 'BASE TABLE'`,
      schemaName,
    );
    const present = new Set(tableRows.map((row) => row.table_name));
    if (WORKSHOP_TABLES.every((table) => present.has(table))) {
      return;
    }
  }

  await db.$executeRawUnsafe(
    `INSERT INTO "${schemaName}".schema_meta (key, value)
     VALUES ('workshop_id', $1)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    workshopId,
  );

  for (const statement of workshopOperationalStatements(schemaName)) {
    await db.$executeRawUnsafe(statement);
  }

  await db.$executeRawUnsafe(
    `INSERT INTO "${schemaName}".schema_meta (key, value)
     VALUES ('schema_version', $1)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    WORKSHOP_SCHEMA_VERSION,
  );
}

export async function ensureWorkshopSchema(
  db: SqlClient,
  workshopId: string,
  schemaName: string,
) {
  assertWorkshopId(workshopId);
  assertSafeSchemaName(schemaName);

  const pending = pendingEnsures.get(schemaName);
  if (pending) {
    await pending;
    return;
  }

  const job = applyWorkshopSchema(db, workshopId, schemaName).finally(() => {
    pendingEnsures.delete(schemaName);
  });
  pendingEnsures.set(schemaName, job);
  await job;
}
