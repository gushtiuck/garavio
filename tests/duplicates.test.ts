import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db";
import { ensureWorkshopSchema, schemaNameForWorkshop, workshopTable } from "@/lib/workshop-schema";
import { findDuplicates } from "@/modules/duplicates/repo";

describe.skipIf(!process.env.DATABASE_URL)("fichas repetidas", () => {
  const shop = () => {
    const workshopId = randomUUID();
    return { workshopId, schemaName: schemaNameForWorkshop(workshopId) };
  };
  const a = shop();
  const b = shop();
  const customer = randomUUID();
  const vehicle = randomUUID();
  const ask = { kind: "cliente" as const, nif: "", phone: "", mobile: "", email: "", exceptId: null };

  beforeAll(async () => {
    await ensureWorkshopSchema(prisma, a.workshopId, a.schemaName);
    await ensureWorkshopSchema(prisma, b.workshopId, b.schemaName);
    await prisma.$executeRawUnsafe(
      `INSERT INTO ${workshopTable(a.schemaName, "customers")}
         (id, name, nif, mobile, email, created_at, updated_at)
       VALUES ($1::uuid, 'Ana', '123456789', '+351 912 345 678', 'Ana@Exemplo.pt', now(), now())`,
      customer,
    );
    await prisma.$executeRawUnsafe(
      `INSERT INTO ${workshopTable(a.schemaName, "vehicles")}
         (id, plate, plate_normalized, vin, created_at, updated_at)
       VALUES ($1::uuid, 'AA-12-BB', 'AA12BB', 'VF1ABC', now(), now())`,
      vehicle,
    );
  });

  afterAll(async () => {
    for (const { schemaName } of [a, b]) {
      await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    }
  });

  it("encontra pelo NIF, pelo telefone escrito de outra forma e pelo email", async () => {
    expect(await findDuplicates(a, { ...ask, nif: "123 456 789" })).toEqual([
      { id: customer, title: "Ana", reason: "o mesmo NIF" },
    ]);
    expect((await findDuplicates(a, { ...ask, phone: "912345678" }))[0]?.reason).toBe("o mesmo telefone");
    expect((await findDuplicates(a, { ...ask, email: "ana@exemplo.pt" }))[0]?.reason).toBe("o mesmo email");
    expect(await findDuplicates(a, { ...ask, phone: "9123" })).toEqual([]);
  });

  it("encontra a viatura pela matrícula ou pelo VIN, e ignora a própria ficha", async () => {
    const query = { kind: "viatura" as const, plate: "aa 12 bb", vin: "", exceptId: null };
    expect((await findDuplicates(a, query))[0]?.reason).toBe("a mesma matrícula");
    expect((await findDuplicates(a, { ...query, plate: "", vin: "vf1abc" }))[0]?.reason).toBe("o mesmo VIN");
    expect(await findDuplicates(a, { ...query, exceptId: vehicle })).toEqual([]);
  });

  it("nunca mostra fichas de outra oficina", async () => {
    expect(await findDuplicates(b, { ...ask, nif: "123456789" })).toEqual([]);
    expect(await findDuplicates(b, { kind: "viatura", plate: "AA12BB", vin: "", exceptId: null })).toEqual([]);
  });
});
