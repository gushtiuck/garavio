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
    } finally {
      await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaA}" CASCADE`);
      await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaB}" CASCADE`);
      await prisma.$disconnect();
    }
  });
});
