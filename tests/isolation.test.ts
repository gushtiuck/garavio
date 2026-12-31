import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { describe, expect, it } from "vitest";
import {
  ensureWorkshopSchema,
  schemaNameForWorkshop,
  workshopTable,
} from "@/lib/workshop-schema";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)("isolamento por schema de oficina", () => {
  it("não mistura clientes entre oficinas", async () => {
    const adapter = new PrismaPg({ connectionString: databaseUrl });
    const prisma = new PrismaClient({ adapter });
    const workshopA = randomUUID();
    const workshopB = randomUUID();
    const schemaA = schemaNameForWorkshop(workshopA);
    const schemaB = schemaNameForWorkshop(workshopB);

    try {
      await ensureWorkshopSchema(prisma, workshopA, schemaA);
      await ensureWorkshopSchema(prisma, workshopB, schemaB);

      await prisma.$executeRawUnsafe(
        `INSERT INTO ${workshopTable(schemaA, "customers")}
          (id, name, created_at, updated_at)
         VALUES ($1, $2, now(), now())`,
        randomUUID(),
        "Cliente A",
      );

      const rowsA = await prisma.$queryRawUnsafe<{ name: string }[]>(
        `SELECT name FROM ${workshopTable(schemaA, "customers")}`,
      );
      const rowsB = await prisma.$queryRawUnsafe<{ name: string }[]>(
        `SELECT name FROM ${workshopTable(schemaB, "customers")}`,
      );

      expect(rowsA.map((row) => row.name)).toContain("Cliente A");
      expect(rowsB).toHaveLength(0);

      const customerA = randomUUID();
      const vehicleA = randomUUID();
      await prisma.$executeRawUnsafe(
        `INSERT INTO ${workshopTable(schemaA, "customers")}
          (id, name, created_at, updated_at)
         VALUES ($1, $2, now(), now())`,
        customerA,
        "Cliente marcação",
      );
      await prisma.$executeRawUnsafe(
        `INSERT INTO ${workshopTable(schemaA, "vehicles")}
          (id, plate, plate_normalized, created_at, updated_at)
         VALUES ($1, $2, $3, now(), now())`,
        vehicleA,
        "AA-00-AA",
        "AA00AA",
      );
      await prisma.$executeRawUnsafe(
        `INSERT INTO ${workshopTable(schemaA, "appointments")}
          (id, customer_id, vehicle_id, appointment_date, period, status, estimated_minutes, created_at, updated_at)
         VALUES ($1, $2, $3, '2026-12-31', 'manha', 'pendente', 60, now(), now())`,
        randomUUID(),
        customerA,
        vehicleA,
      );

      const appointmentsA = await prisma.$queryRawUnsafe<{ id: string }[]>(
        `SELECT id FROM ${workshopTable(schemaA, "appointments")}`,
      );
      const appointmentsB = await prisma.$queryRawUnsafe<{ id: string }[]>(
        `SELECT id FROM ${workshopTable(schemaB, "appointments")}`,
      );
      expect(appointmentsA).toHaveLength(1);
      expect(appointmentsB).toHaveLength(0);

      await prisma.$executeRawUnsafe(
        `INSERT INTO ${workshopTable(schemaA, "quotes")}
          (id, number, customer_id, vehicle_id, quote_date, valid_until, status,
           labor_cents, parts_cents, discount_cents, net_cents, vat_cents, total_cents,
           created_at, updated_at)
         VALUES ($1, $2, $3, $4, '2026-12-31', '2027-01-15', 'rascunho',
           8500, 0, 0, 8500, 1955, 10455, now(), now())`,
        randomUUID(),
        "ORC-00001",
        customerA,
        vehicleA,
      );

      const quotesA = await prisma.$queryRawUnsafe<{ number: string }[]>(
        `SELECT number FROM ${workshopTable(schemaA, "quotes")}`,
      );
      const quotesB = await prisma.$queryRawUnsafe<{ number: string }[]>(
        `SELECT number FROM ${workshopTable(schemaB, "quotes")}`,
      );
      expect(quotesA.map((row) => row.number)).toContain("ORC-00001");
      expect(quotesB).toHaveLength(0);

      await prisma.$executeRawUnsafe(
        `INSERT INTO ${workshopTable(schemaA, "work_orders")}
          (id, number, customer_id, vehicle_id, status, created_at, updated_at)
         VALUES ($1, $2, $3, $4, 'aberta', now(), now())`,
        randomUUID(),
        "FO-00001",
        customerA,
        vehicleA,
      );
      const workOrdersA = await prisma.$queryRawUnsafe<{ number: string }[]>(
        `SELECT number FROM ${workshopTable(schemaA, "work_orders")}`,
      );
      const workOrdersB = await prisma.$queryRawUnsafe<{ number: string }[]>(
        `SELECT number FROM ${workshopTable(schemaB, "work_orders")}`,
      );
      expect(workOrdersA.map((row) => row.number)).toContain("FO-00001");
      expect(workOrdersB).toHaveLength(0);

      await prisma.$executeRawUnsafe(
        `INSERT INTO ${workshopTable(schemaA, "service_time_estimates")}
          (id, suggested_minutes, sample_count, hierarchy_level, reliability, provisional,
           algorithm_version, history_json, created_at)
         VALUES ($1, 90, 1, 'servico', 'provisoria', true, 'time-median-v1', '[]', now())`,
        randomUUID(),
      );
      const estimatesA = await prisma.$queryRawUnsafe<{ id: string }[]>(
        `SELECT id FROM ${workshopTable(schemaA, "service_time_estimates")}`,
      );
      const estimatesB = await prisma.$queryRawUnsafe<{ id: string }[]>(
        `SELECT id FROM ${workshopTable(schemaB, "service_time_estimates")}`,
      );
      expect(estimatesA).toHaveLength(1);
      expect(estimatesB).toHaveLength(0);

      await prisma.$executeRawUnsafe(
        `INSERT INTO ${workshopTable(schemaA, "vehicle_identifications")}
          (id, status, suggested_plate, suggested_plate_normalized, external_lookup_status, created_at, updated_at)
         VALUES ($1, 'processada', 'AA-00-AA', 'AA00AA', 'nao_contratado', now(), now())`,
        randomUUID(),
      );
      const identificationsA = await prisma.$queryRawUnsafe<{ suggested_plate: string }[]>(
        `SELECT suggested_plate FROM ${workshopTable(schemaA, "vehicle_identifications")}`,
      );
      const identificationsB = await prisma.$queryRawUnsafe<{ suggested_plate: string }[]>(
        `SELECT suggested_plate FROM ${workshopTable(schemaB, "vehicle_identifications")}`,
      );
      expect(identificationsA.map((row) => row.suggested_plate)).toContain("AA-00-AA");
      expect(identificationsB).toHaveLength(0);
    } finally {
      await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaA}" CASCADE`);
      await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaB}" CASCADE`);
      await prisma.$disconnect();
    }
  });
});
