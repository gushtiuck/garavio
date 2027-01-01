import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MECHANIC_STATUSES } from "@/lib/appointments";

describe("estados do mecânico", () => {
  it("só deixa marcar em execução, aguarda peças e pronto", () => {
    expect(new Set(Object.values(MECHANIC_STATUSES).flat())).toEqual(
      new Set(["em_execucao", "aguarda_pecas", "concluida"]),
    );
    expect(MECHANIC_STATUSES.entregue).toEqual([]);
    expect(MECHANIC_STATUSES.cancelada).toEqual([]);
  });
});

describe.skipIf(!process.env.DATABASE_URL)("trabalho do mecânico", () => {
  const TODAY = "2027-01-01";
  const workshopId = randomUUID();
  const ana = randomUUID();
  const rui = randomUUID();
  const customer = randomUUID();
  let close = async () => {};
  let run: (sql: string, ...values: unknown[]) => Promise<unknown>;
  let plates: (mechanicId: string) => Promise<string[]>;
  let table: (name: string) => string;

  async function appointment(
    plate: string,
    input: { date?: string; status?: string; mechanic?: string | null },
  ) {
    const id = randomUUID();
    const vehicle = randomUUID();
    await run(
      `INSERT INTO ${table("vehicles")} (id, plate, plate_normalized) VALUES ($1,$2,$2)`,
      vehicle,
      plate,
    );
    await run(
      `INSERT INTO ${table("appointments")}
        (id, customer_id, vehicle_id, appointment_date, period, status, preferred_mechanic_id)
       VALUES ($1,$2,$3,$4::date,'manha',$5,$6)`,
      id,
      customer,
      vehicle,
      input.date ?? TODAY,
      input.status ?? "confirmada",
      input.mechanic ?? null,
    );
    return { id, vehicle };
  }

  function schedule(
    job: { id: string; vehicle: string },
    mechanic: string | null,
    date = TODAY,
  ) {
    return run(
      `INSERT INTO ${table("work_schedules")}
        (id, appointment_id, vehicle_id, mechanic_id, work_date, period, title, duration_minutes, status)
       VALUES ($1,$2,$3,$4,$5::date,'manha','Trabalho',60,'planeado')`,
      randomUUID(),
      job.id,
      job.vehicle,
      mechanic,
      date,
    );
  }

  beforeAll(async () => {
    const { prisma } = await import("@/lib/db");
    const schema = await import("@/lib/workshop-schema");
    const { listMechanicJobs } = await import("@/modules/my-work/repo");
    const schemaName = schema.schemaNameForWorkshop(workshopId);
    await schema.ensureWorkshopSchema(prisma, workshopId, schemaName);
    table = (name) => schema.workshopTable(schemaName, name);
    run = (sql, ...values) => prisma.$executeRawUnsafe(sql, ...values);
    plates = async (mechanicId) =>
      (
        await listMechanicJobs({ workshopId, schemaName }, mechanicId, TODAY)
      ).map((job) => job.plate);
    close = async () => {
      await run(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
      await prisma.$disconnect();
    };
    for (const [id, name] of [
      [ana, "Ana"],
      [rui, "Rui"],
    ]) {
      await run(
        `INSERT INTO ${table("mechanics")} (id, name) VALUES ($1,$2)`,
        id,
        name,
      );
    }
    await run(
      `INSERT INTO ${table("customers")} (id, name) VALUES ($1,'Cliente')`,
      customer,
    );
  });

  afterAll(() => close());

  it("mostra a cada um só o que tem para hoje", async () => {
    await appointment("HOJE-ANA", { mechanic: ana });
    await appointment("HOJE-RUI", { mechanic: rui });
    await appointment("SEM-NINGUEM", {});
    await appointment("AMANHA", { mechanic: ana, date: "2027-01-02" });
    await appointment("CANCELADA", { mechanic: ana, status: "cancelada" });
    await appointment("ONTEM-PARADO", {
      mechanic: ana,
      date: "2026-12-31",
      status: "aguarda_pecas",
    });
    await appointment("ONTEM-FALTOU", { mechanic: ana, date: "2026-12-31" });

    expect(await plates(ana)).toEqual(["ONTEM-PARADO", "HOJE-ANA"]);
    expect(await plates(rui)).toEqual(["HOJE-RUI"]);
  });

  it("o planeamento manda mais do que a marcação, e a folha mais do que ambos", async () => {
    const replanned = await appointment("REPLANEADO", { mechanic: ana });
    await schedule(replanned, rui);
    expect(await plates(ana)).not.toContain("REPLANEADO");
    expect(await plates(rui)).toContain("REPLANEADO");

    await run(
      `INSERT INTO ${table("work_orders")}
        (id, number, customer_id, vehicle_id, appointment_id, mechanic_id, status)
       VALUES ($1,'FO-1',$2,$3,$4,$5,'recebida')`,
      randomUUID(),
      customer,
      replanned.vehicle,
      replanned.id,
      ana,
    );
    expect(await plates(ana)).toContain("REPLANEADO");
    expect(await plates(rui)).not.toContain("REPLANEADO");
  });

  it("mostra no dia planeado um carro que entrou antes", async () => {
    const early = await appointment("ENTROU-ANTES", {
      mechanic: rui,
      date: "2026-12-30",
    });
    await schedule(early, rui);
    expect(await plates(rui)).toContain("ENTROU-ANTES");
  });
});
