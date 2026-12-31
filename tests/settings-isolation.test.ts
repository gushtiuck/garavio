import "dotenv/config";
import { randomUUID } from "node:crypto";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { describe, expect, it } from "vitest";

const databaseUrl = process.env.DATABASE_URL;

describe.skipIf(!databaseUrl)("isolamento das definições por oficina", () => {
  it("não mistura capacidade nem horários entre oficinas", async () => {
    const adapter = new PrismaPg({ connectionString: databaseUrl });
    const prisma = new PrismaClient({ adapter });
    const tenantId = randomUUID();
    const workshopA = randomUUID();
    const workshopB = randomUUID();

    try {
      await prisma.tenant.create({
        data: { id: tenantId, name: "Tenant teste", slug: `teste-${tenantId}` },
      });
      await prisma.workshop.create({
        data: {
          id: workshopA,
          tenantId,
          schemaName: `ws_${workshopA.replaceAll("-", "")}`,
          name: "Oficina A",
          settings: {
            create: {
              liftCount: 3,
              bayCount: 6,
              efficiencyPercent: 70,
              serviceDays: "1,2,3",
            },
          },
        },
      });
      await prisma.workshop.create({
        data: {
          id: workshopB,
          tenantId,
          schemaName: `ws_${workshopB.replaceAll("-", "")}`,
          name: "Oficina B",
          settings: {
            create: {
              liftCount: 1,
              bayCount: 2,
              efficiencyPercent: 90,
              serviceDays: "1,2,3,4,5",
            },
          },
        },
      });

      const settingsA = await prisma.workshopSettings.findUnique({
        where: { workshopId: workshopA },
      });
      const settingsB = await prisma.workshopSettings.findUnique({
        where: { workshopId: workshopB },
      });

      expect(settingsA?.liftCount).toBe(3);
      expect(settingsA?.serviceDays).toBe("1,2,3");
      expect(settingsB?.liftCount).toBe(1);
      expect(settingsB?.bayCount).toBe(2);
      expect(settingsB?.efficiencyPercent).toBe(90);
    } finally {
      await prisma.workshopSettings.deleteMany({
        where: { workshopId: { in: [workshopA, workshopB] } },
      });
      await prisma.workshop.deleteMany({
        where: { id: { in: [workshopA, workshopB] } },
      });
      await prisma.tenant.deleteMany({ where: { id: tenantId } });
      await prisma.$disconnect();
    }
  });
});
