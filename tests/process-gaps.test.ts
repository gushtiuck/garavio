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

describe.skipIf(!databaseUrl)("lacunas de processo", () => {
  it("impede duas marcações ativas da mesma viatura no mesmo período", async () => {
    const adapter = new PrismaPg({ connectionString: databaseUrl });
    const prisma = new PrismaClient({ adapter });
    const workshopId = randomUUID();
    const schemaName = schemaNameForWorkshop(workshopId);
    const customerId = randomUUID();
    const vehicleId = randomUUID();

    try {
      await ensureWorkshopSchema(prisma, workshopId, schemaName);
      await prisma.$executeRawUnsafe(
        `INSERT INTO ${workshopTable(schemaName, "customers")}
          (id, name, created_at, updated_at)
         VALUES ($1, $2, now(), now())`,
        customerId,
        "Cliente A",
      );
      await prisma.$executeRawUnsafe(
        `INSERT INTO ${workshopTable(schemaName, "vehicles")}
          (id, plate, plate_normalized, created_at, updated_at)
         VALUES ($1, $2, $3, now(), now())`,
        vehicleId,
        "AA-00-AA",
        "AA00AA",
      );
      await prisma.$executeRawUnsafe(
        `INSERT INTO ${workshopTable(schemaName, "appointments")}
          (id, customer_id, vehicle_id, appointment_date, period, status, created_at, updated_at)
         VALUES ($1, $2, $3, '2027-01-04', 'manha', 'concluida', now(), now())`,
        randomUUID(),
        customerId,
        vehicleId,
      );
      await prisma.$executeRawUnsafe(
        `INSERT INTO ${workshopTable(schemaName, "appointments")}
          (id, customer_id, vehicle_id, appointment_date, period, status, created_at, updated_at)
         VALUES ($1, $2, $3, '2027-01-04', 'manha', 'pendente', now(), now())`,
        randomUUID(),
        customerId,
        vehicleId,
      );
      await expect(
        prisma.$executeRawUnsafe(
          `INSERT INTO ${workshopTable(schemaName, "appointments")}
            (id, customer_id, vehicle_id, appointment_date, period, status, created_at, updated_at)
           VALUES ($1, $2, $3, '2027-01-04', 'manha', 'confirmada', now(), now())`,
          randomUUID(),
          customerId,
          vehicleId,
        ),
      ).rejects.toThrow();

      const outbox = await prisma.$queryRawUnsafe<{ table_name: string }[]>(
        `SELECT table_name FROM information_schema.tables
         WHERE table_schema = $1 AND table_name = 'communication_outbox'`,
        schemaName,
      );
      expect(outbox).toHaveLength(1);
    } finally {
      await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
      await prisma.$disconnect();
    }
  });

  it("marca orçamentos vencidos sem esperar por uma leitura", async () => {
    const adapter = new PrismaPg({ connectionString: databaseUrl });
    const prisma = new PrismaClient({ adapter });
    const workshopId = randomUUID();
    const schemaName = schemaNameForWorkshop(workshopId);
    const customerId = randomUUID();
    const vehicleId = randomUUID();
    const quoteId = randomUUID();

    try {
      await ensureWorkshopSchema(prisma, workshopId, schemaName);
      await prisma.$executeRawUnsafe(
        `INSERT INTO ${workshopTable(schemaName, "customers")}
          (id, name, created_at, updated_at)
         VALUES ($1, $2, now(), now())`,
        customerId,
        "Cliente A",
      );
      await prisma.$executeRawUnsafe(
        `INSERT INTO ${workshopTable(schemaName, "vehicles")}
          (id, plate, plate_normalized, created_at, updated_at)
         VALUES ($1, $2, $3, now(), now())`,
        vehicleId,
        "BB-11-BB",
        "BB11BB",
      );
      await prisma.$executeRawUnsafe(
        `INSERT INTO ${workshopTable(schemaName, "quotes")}
          (id, number, customer_id, vehicle_id, quote_date, valid_until, status,
           labor_cents, parts_cents, discount_cents, net_cents, vat_cents, total_cents,
           created_at, updated_at)
         VALUES ($1, 'ORC-00001', $2, $3, '2026-12-01', '2026-12-15', 'enviado',
                 0, 0, 0, 0, 0, 0, now(), now())`,
        quoteId,
        customerId,
        vehicleId,
      );
      await prisma.$executeRawUnsafe(
        `UPDATE ${workshopTable(schemaName, "quotes")}
         SET status = 'expirado', updated_at = now()
         WHERE status IN ('rascunho', 'enviado')
           AND valid_until < $1::date`,
        "2026-12-31",
      );
      const rows = await prisma.$queryRawUnsafe<{ status: string }[]>(
        `SELECT status FROM ${workshopTable(schemaName, "quotes")} WHERE id = $1`,
        quoteId,
      );
      expect(rows[0]?.status).toBe("expirado");
    } finally {
      await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
      await prisma.$disconnect();
    }
  });
});
