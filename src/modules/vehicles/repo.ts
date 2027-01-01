import { randomUUID } from "node:crypto";
import { dateSql, LIST_CAP, searchCondition } from "@/lib/list-search";
import type { SessionContext } from "@/lib/session-context";
import { withWorkshopSchema, withWorkshopWrite } from "@/lib/workshop-db";

type WorkshopRef = {
  workshopId: string;
  schemaName: string;
};

export type VehicleRecord = {
  id: string;
  plate: string;
  plate_normalized: string;
  vin: string | null;
  brand: string | null;
  model: string | null;
  version: string | null;
  engine: string | null;
  engine_code: string | null;
  fuel: string | null;
  displacement_cc: number | null;
  power_kw: number | null;
  year: number | null;
  first_registration_date: Date | null;
  gearbox: string | null;
  body: string | null;
  color: string | null;
  mileage: number | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
};

export type VehicleInput = {
  plate: string;
  plateNormalized: string;
  vin: string | null;
  brand: string | null;
  model: string | null;
  version: string | null;
  engine: string | null;
  engineCode: string | null;
  fuel: string | null;
  displacementCc: number | null;
  powerKw: number | null;
  year: number | null;
  firstRegistrationDate: string | null;
  gearbox: string | null;
  body: string | null;
  color: string | null;
  mileage: number | null;
  notes: string | null;
  customerId: string | null;
};

export type VehicleListItem = VehicleRecord & { customer_name: string | null };

export async function listVehicles(context: WorkshopRef, query?: string) {
  const db = await withWorkshopSchema(context);
  const search = searchCondition(query, {
    contains: [
      "v.plate",
      "v.plate_normalized",
      "v.vin",
      "v.brand",
      "v.model",
      "v.version",
      "v.engine",
      "v.engine_code",
      "v.fuel",
      "v.displacement_cc",
      "v.power_kw",
      "v.year",
      dateSql("v.first_registration_date"),
      "v.gearbox",
      "v.body",
      "v.color",
      "v.mileage",
      "v.notes",
      "c.name",
      `(SELECT string_agg(concat_ws(' ', h.plate, h.plate_normalized), ' ')
        FROM ${db.table("vehicle_plate_history")} h WHERE h.vehicle_id = v.id)`,
    ],
  });
  return db.query<VehicleListItem>(
    `SELECT v.*, c.name AS customer_name
     FROM ${db.table("vehicles")} v
     LEFT JOIN ${db.table("vehicle_ownership")} o
       ON o.vehicle_id = v.id AND o.ended_at IS NULL
     LEFT JOIN ${db.table("customers")} c ON c.id = o.customer_id
     WHERE ${search.sql}
     ORDER BY v.plate ASC
     LIMIT ${LIST_CAP}`,
    ...search.values,
  );
}

export async function getVehicle(context: WorkshopRef, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<VehicleRecord>(
    `SELECT * FROM ${db.table("vehicles")} WHERE id = $1`,
    id,
  );
  return rows[0] ?? null;
}

export async function findVehicleByPlate(
  context: SessionContext,
  plateNormalized: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<VehicleRecord>(
    `SELECT v.*
     FROM ${db.table("vehicles")} v
     LEFT JOIN ${db.table("vehicle_plate_history")} h ON h.vehicle_id = v.id
     WHERE v.plate_normalized = $1 OR h.plate_normalized = $1
     LIMIT 1`,
    plateNormalized,
  );
  return rows[0] ?? null;
}

export async function findVehicleByVin(context: SessionContext, vin: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<VehicleRecord>(
    `SELECT * FROM ${db.table("vehicles")} WHERE vin = $1`,
    vin,
  );
  return rows[0] ?? null;
}

export async function insertVehicle(context: SessionContext, input: VehicleInput) {
  return withWorkshopWrite(context, () => insertVehicleRows(context, input));
}

async function insertVehicleRows(context: SessionContext, input: VehicleInput) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  const now = new Date();
  await db.execute(
    `INSERT INTO ${db.table("vehicles")} (
      id, plate, plate_normalized, vin, brand, model, version, engine, engine_code,
      fuel, displacement_cc, power_kw, year, first_registration_date, gearbox, body,
      color, mileage, notes, created_at, updated_at
    ) VALUES (
      $1,$2,$3,$4,$5,$6,$7,$8,$9,
      $10,$11,$12,$13,$14,$15,$16,
      $17,$18,$19,$20,$21
    )`,
    id,
    input.plate,
    input.plateNormalized,
    input.vin,
    input.brand,
    input.model,
    input.version,
    input.engine,
    input.engineCode,
    input.fuel,
    input.displacementCc,
    input.powerKw,
    input.year,
    input.firstRegistrationDate,
    input.gearbox,
    input.body,
    input.color,
    input.mileage,
    input.notes,
    now,
    now,
  );
  await db.execute(
    `INSERT INTO ${db.table("vehicle_plate_history")}
      (id, vehicle_id, plate, plate_normalized, started_at)
     VALUES ($1,$2,$3,$4,$5)`,
    randomUUID(),
    id,
    input.plate,
    input.plateNormalized,
    now,
  );
  if (input.customerId) {
    await db.execute(
      `INSERT INTO ${db.table("vehicle_ownership")}
        (id, vehicle_id, customer_id, started_at)
       VALUES ($1,$2,$3,$4)`,
      randomUUID(),
      id,
      input.customerId,
      now,
    );
  }
  if (input.mileage != null) {
    await db.execute(
      `INSERT INTO ${db.table("vehicle_mileage_history")}
        (id, vehicle_id, mileage, recorded_at)
       VALUES ($1,$2,$3,$4)`,
      randomUUID(),
      id,
      input.mileage,
      now,
    );
  }
  return id;
}

export async function updateVehicle(
  context: SessionContext,
  id: string,
  input: VehicleInput,
  previous: VehicleRecord,
) {
  const db = await withWorkshopSchema(context);
  const now = new Date();
  await db.execute(
    `UPDATE ${db.table("vehicles")} SET
      plate = $2, plate_normalized = $3, vin = $4, brand = $5, model = $6, version = $7,
      engine = $8, engine_code = $9, fuel = $10, displacement_cc = $11, power_kw = $12,
      year = $13, first_registration_date = $14, gearbox = $15, body = $16, color = $17,
      mileage = $18, notes = $19, updated_at = $20
     WHERE id = $1`,
    id,
    input.plate,
    input.plateNormalized,
    input.vin,
    input.brand,
    input.model,
    input.version,
    input.engine,
    input.engineCode,
    input.fuel,
    input.displacementCc,
    input.powerKw,
    input.year,
    input.firstRegistrationDate,
    input.gearbox,
    input.body,
    input.color,
    input.mileage,
    input.notes,
    now,
  );

  if (previous.plate_normalized !== input.plateNormalized) {
    await db.execute(
      `UPDATE ${db.table("vehicle_plate_history")}
       SET ended_at = $2
       WHERE vehicle_id = $1 AND ended_at IS NULL`,
      id,
      now,
    );
    await db.execute(
      `INSERT INTO ${db.table("vehicle_plate_history")}
        (id, vehicle_id, plate, plate_normalized, started_at)
       VALUES ($1,$2,$3,$4,$5)`,
      randomUUID(),
      id,
      input.plate,
      input.plateNormalized,
      now,
    );
  }

  if (input.mileage != null && input.mileage !== previous.mileage) {
    await db.execute(
      `INSERT INTO ${db.table("vehicle_mileage_history")}
        (id, vehicle_id, mileage, recorded_at)
       VALUES ($1,$2,$3,$4)`,
      randomUUID(),
      id,
      input.mileage,
      now,
    );
  }
}

export async function recordVehicleMileage(
  context: SessionContext,
  vehicleId: string,
  mileage: number,
) {
  const db = await withWorkshopSchema(context);
  const previous = await getVehicle(context, vehicleId);
  if (!previous) {
    throw new Error("Veículo não encontrado.");
  }
  if (previous.mileage === mileage) {
    return;
  }
  const now = new Date();
  await db.execute(
    `UPDATE ${db.table("vehicles")}
     SET mileage = $2, updated_at = $3
     WHERE id = $1`,
    vehicleId,
    mileage,
    now,
  );
  await db.execute(
    `INSERT INTO ${db.table("vehicle_mileage_history")}
      (id, vehicle_id, mileage, recorded_at, notes)
     VALUES ($1,$2,$3,$4,$5)`,
    randomUUID(),
    vehicleId,
    mileage,
    now,
    "Receção",
  );
}

export async function changeVehicleOwner(
  context: SessionContext,
  vehicleId: string,
  customerId: string,
) {
  return withWorkshopWrite(context, async () => {
    const db = await withWorkshopSchema(context);
    await db.query(
      `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))::text AS locked`,
      `${context.schemaName}:dono:${vehicleId}`,
    );
    const now = new Date();
    await db.execute(
      `UPDATE ${db.table("vehicle_ownership")}
       SET ended_at = $2
       WHERE vehicle_id = $1 AND ended_at IS NULL`,
      vehicleId,
      now,
    );
    await db.execute(
      `INSERT INTO ${db.table("vehicle_ownership")}
        (id, vehicle_id, customer_id, started_at)
       VALUES ($1,$2,$3,$4)`,
      randomUUID(),
      vehicleId,
      customerId,
      now,
    );
  });
}

export async function getCurrentVehicleOwner(
  context: SessionContext,
  vehicleId: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<{ customer_id: string; customer_name: string }>(
    `SELECT o.customer_id, c.name AS customer_name
     FROM ${db.table("vehicle_ownership")} o
     JOIN ${db.table("customers")} c ON c.id = o.customer_id
     WHERE o.vehicle_id = $1 AND o.ended_at IS NULL
     ORDER BY o.started_at DESC, o.id DESC
     LIMIT 1`,
    vehicleId,
  );
  return rows[0] ?? null;
}

export async function getVehicleHistory(context: SessionContext, vehicleId: string) {
  const db = await withWorkshopSchema(context);
  const [owners, plates, mileage] = await Promise.all([
    db.query<{
      customer_id: string;
      customer_name: string;
      started_at: Date;
      ended_at: Date | null;
    }>(
      `SELECT o.customer_id, c.name AS customer_name, o.started_at, o.ended_at
       FROM ${db.table("vehicle_ownership")} o
       JOIN ${db.table("customers")} c ON c.id = o.customer_id
       WHERE o.vehicle_id = $1
       ORDER BY o.started_at DESC`,
      vehicleId,
    ),
    db.query<{
      plate: string;
      started_at: Date;
      ended_at: Date | null;
    }>(
      `SELECT plate, started_at, ended_at
       FROM ${db.table("vehicle_plate_history")}
       WHERE vehicle_id = $1
       ORDER BY started_at DESC`,
      vehicleId,
    ),
    db.query<{ mileage: number; recorded_at: Date }>(
      `SELECT mileage, recorded_at
       FROM ${db.table("vehicle_mileage_history")}
       WHERE vehicle_id = $1
       ORDER BY recorded_at DESC`,
      vehicleId,
    ),
  ]);
  return { owners, plates, mileage };
}
