import { randomUUID } from "node:crypto";
import type { SessionContext } from "@/lib/session-context";
import { ABSENCE_KINDS } from "@/lib/absences";
import { dateSql, labelSql, LIST_CAP, searchCondition } from "@/lib/list-search";
import { withWorkshopSchema } from "@/lib/workshop-db";

export type MechanicRecord = {
  id: string;
  user_id: string | null;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  active: boolean;
  created_at: Date;
  updated_at: Date;
};

export type AvailabilityRecord = {
  id: string;
  mechanic_id: string;
  weekday: number;
  start_time: string;
  end_time: string;
};

export type AbsenceRecord = {
  id: string;
  mechanic_id: string;
  kind: string;
  starts_at: Date;
  ends_at: Date;
  notes: string | null;
};

export async function listMechanics(context: SessionContext) {
  const db = await withWorkshopSchema(context);
  return db.query<MechanicRecord>(
    `SELECT * FROM ${db.table("mechanics")} ORDER BY name ASC`,
  );
}

export async function getMechanic(context: SessionContext, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<MechanicRecord>(
    `SELECT * FROM ${db.table("mechanics")} WHERE id = $1`,
    id,
  );
  return rows[0] ?? null;
}

export async function findMechanicByUserId(context: SessionContext, userId: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<MechanicRecord>(
    `SELECT * FROM ${db.table("mechanics")}
     WHERE user_id = $1 AND active = true
     LIMIT 1`,
    userId,
  );
  return rows[0] ?? null;
}

/** Liga a conta a uma ficha e desliga-a de qualquer outra; null só desliga. */
export async function linkMechanicToUser(
  context: SessionContext,
  userId: string,
  mechanicId: string | null,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("mechanics")}
     SET user_id = CASE WHEN id = $2::uuid THEN $1::uuid END, updated_at = now()
     WHERE user_id = $1::uuid OR id = $2::uuid`,
    userId,
    mechanicId,
  );
}

export async function insertMechanic(
  context: SessionContext,
  input: {
    name: string;
    phone: string | null;
    email: string | null;
    notes: string | null;
    userId: string | null;
  },
) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  await db.execute(
    `INSERT INTO ${db.table("mechanics")}
      (id, user_id, name, phone, email, notes, active, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,true,now(),now())`,
    id,
    input.userId,
    input.name,
    input.phone,
    input.email,
    input.notes,
  );
  return id;
}

export async function updateMechanic(
  context: SessionContext,
  id: string,
  input: {
    name: string;
    phone: string | null;
    email: string | null;
    notes: string | null;
    active: boolean;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("mechanics")}
     SET name = $2, phone = $3, email = $4, notes = $5, active = $6, updated_at = now()
     WHERE id = $1`,
    id,
    input.name,
    input.phone,
    input.email,
    input.notes,
    input.active,
  );
}

export async function listAvailability(context: SessionContext, mechanicId: string) {
  const db = await withWorkshopSchema(context);
  return db.query<AvailabilityRecord>(
    `SELECT * FROM ${db.table("mechanic_availability")}
     WHERE mechanic_id = $1
     ORDER BY weekday, start_time`,
    mechanicId,
  );
}

export async function replaceAvailability(
  context: SessionContext,
  mechanicId: string,
  slots: { weekday: number; startTime: string; endTime: string }[],
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `DELETE FROM ${db.table("mechanic_availability")} WHERE mechanic_id = $1`,
    mechanicId,
  );
  for (const slot of slots) {
    await db.execute(
      `INSERT INTO ${db.table("mechanic_availability")}
        (id, mechanic_id, weekday, start_time, end_time)
       VALUES ($1,$2,$3,$4,$5)`,
      randomUUID(),
      mechanicId,
      slot.weekday,
      slot.startTime,
      slot.endTime,
    );
  }
}

export async function listAbsences(context: SessionContext, mechanicId?: string) {
  const db = await withWorkshopSchema(context);
  if (mechanicId) {
    return db.query<AbsenceRecord>(
      `SELECT * FROM ${db.table("mechanic_absences")}
       WHERE mechanic_id = $1
       ORDER BY starts_at DESC`,
      mechanicId,
    );
  }
  return db.query<AbsenceRecord>(
    `SELECT * FROM ${db.table("mechanic_absences")} ORDER BY starts_at DESC LIMIT 100`,
  );
}

export type AbsenceListItem = AbsenceRecord & { mechanic_name: string };

export async function searchAbsences(context: SessionContext, query?: string) {
  const db = await withWorkshopSchema(context);
  const search = searchCondition(query, {
    contains: [
      "m.name",
      "a.notes",
      dateSql("a.starts_at"),
      dateSql("a.ends_at"),
      labelSql("a.kind", ABSENCE_KINDS),
    ],
  });
  return db.query<AbsenceListItem>(
    `SELECT a.*, m.name AS mechanic_name
     FROM ${db.table("mechanic_absences")} a
     JOIN ${db.table("mechanics")} m ON m.id = a.mechanic_id
     WHERE ${search.sql}
     ORDER BY a.starts_at DESC
     LIMIT ${LIST_CAP}`,
    ...search.values,
  );
}

export async function getAbsence(context: SessionContext, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<AbsenceRecord>(
    `SELECT * FROM ${db.table("mechanic_absences")} WHERE id::text = $1`,
    id,
  );
  return rows[0] ?? null;
}

export async function updateAbsence(
  context: SessionContext,
  id: string,
  input: {
    mechanicId: string;
    kind: string;
    startsAt: Date;
    endsAt: Date;
    notes: string | null;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("mechanic_absences")}
     SET mechanic_id = $2, kind = $3, starts_at = $4, ends_at = $5, notes = $6
     WHERE id = $1`,
    id,
    input.mechanicId,
    input.kind,
    input.startsAt,
    input.endsAt,
    input.notes,
  );
}

export async function insertAbsence(
  context: SessionContext,
  input: {
    mechanicId: string;
    kind: string;
    startsAt: Date;
    endsAt: Date;
    notes: string | null;
  },
) {
  const db = await withWorkshopSchema(context);
  const id = randomUUID();
  await db.execute(
    `INSERT INTO ${db.table("mechanic_absences")}
      (id, mechanic_id, kind, starts_at, ends_at, notes)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    id,
    input.mechanicId,
    input.kind,
    input.startsAt,
    input.endsAt,
    input.notes,
  );
  return id;
}
