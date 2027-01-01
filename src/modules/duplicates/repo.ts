import { normalizePhone } from "@/lib/capture";
import { normalizeNif } from "@/lib/nif";
import { normalizePlate, normalizeVin } from "@/lib/plate";
import { withWorkshopSchema } from "@/lib/workshop-db";

type WorkshopRef = Parameters<typeof withWorkshopSchema>[0];

export type Duplicate = { id: string; title: string; reason: string };

export type DuplicateQuery =
  | { kind: "cliente"; nif: string; phone: string; mobile: string; email: string; exceptId: string | null }
  | { kind: "viatura"; plate: string; vin: string; exceptId: string | null };

function phoneKey(value: string) {
  const digits = normalizePhone(value).slice(-9);
  return digits.length === 9 ? digits : null;
}

/** Fichas desta oficina com os mesmos dados que identificam a que se está a escrever. */
export async function findDuplicates(
  context: WorkshopRef,
  query: DuplicateQuery,
): Promise<Duplicate[]> {
  const db = await withWorkshopSchema(context);
  if (query.kind === "viatura") {
    const plate = normalizePlate(query.plate) || null;
    const vin = normalizeVin(query.vin) || null;
    if (!plate && !vin) return [];
    const rows = await db.query<{ id: string; plate: string; same_plate: boolean | null }>(
      `SELECT id::text AS id, plate, plate_normalized = $1::text AS same_plate
       FROM ${db.table("vehicles")}
       WHERE (plate_normalized = $1::text OR upper(vin) = $2::text)
         AND ($3::text IS NULL OR id::text <> $3::text)
       LIMIT 3`,
      plate,
      vin,
      query.exceptId,
    );
    return rows.map((row) => ({
      id: row.id,
      title: row.plate,
      reason: row.same_plate ? "a mesma matrícula" : "o mesmo VIN",
    }));
  }

  const nif = normalizeNif(query.nif) || null;
  const phones = [phoneKey(query.phone), phoneKey(query.mobile)].filter(
    (item): item is string => item !== null,
  );
  const email = query.email.trim().toLowerCase() || null;
  if (!nif && phones.length === 0 && !email) return [];
  const digits = (column: string) =>
    `right(regexp_replace(coalesce(${column}, ''), '\\D', '', 'g'), 9)`;
  const rows = await db.query<{
    id: string;
    name: string;
    same_nif: boolean | null;
    same_phone: boolean | null;
  }>(
    `SELECT id::text AS id, name,
            nif = $1::text AS same_nif,
            (${digits("phone")} = ANY($2::text[]) OR ${digits("mobile")} = ANY($2::text[])) AS same_phone
     FROM ${db.table("customers")}
     WHERE (nif = $1::text
            OR ${digits("phone")} = ANY($2::text[])
            OR ${digits("mobile")} = ANY($2::text[])
            OR lower(email) = $3::text)
       AND ($4::text IS NULL OR id::text <> $4::text)
     ORDER BY (nif = $1::text) DESC NULLS LAST, name
     LIMIT 3`,
    nif,
    phones,
    email,
    query.exceptId,
  );
  return rows.map((row) => ({
    id: row.id,
    title: row.name,
    reason: row.same_nif ? "o mesmo NIF" : row.same_phone ? "o mesmo telefone" : "o mesmo email",
  }));
}
