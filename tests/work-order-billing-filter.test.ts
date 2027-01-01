import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ROLE_PERMISSIONS } from "@/lib/permissions";
import type { SessionContext } from "@/lib/session-context";
import { searchWorkOrders } from "@/modules/work-orders/repo";

describe.skipIf(!process.env.DATABASE_URL)("filtro de faturação das folhas", () => {
  const workshopId = randomUUID();
  const customer = randomUUID();
  const vehicle = randomUUID();
  const openOrder = randomUUID();
  const waitingOrder = randomUUID();
  const billedOrder = randomUUID();
  let close = async () => {};
  let run: (sql: string, ...values: unknown[]) => Promise<unknown>;
  let table: (name: string) => string;
  let context: SessionContext;

  beforeAll(async () => {
    const { prisma } = await import("@/lib/db");
    const schema = await import("@/lib/workshop-schema");
    const schemaName = schema.schemaNameForWorkshop(workshopId);
    await schema.ensureWorkshopSchema(prisma, workshopId, schemaName);
    context = {
      workshopId,
      schemaName,
      timezone: "Europe/Lisbon",
      tenantId: randomUUID(),
      userId: randomUUID(),
      email: "filtro@garavio.local",
      name: "Filtro",
      tenantName: "Teste",
      workshopName: "Teste",
      roleCode: "RECECIONISTA",
      permissions: ROLE_PERMISSIONS.RECECIONISTA!,
      workshops: [],
    };
    table = (name) => schema.workshopTable(schemaName, name);
    run = (sql, ...values) => prisma.$executeRawUnsafe(sql, ...values);
    close = async () => {
      await run(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
      await prisma.$disconnect();
    };
    await run(`INSERT INTO ${table("customers")} (id, name) VALUES ($1,'Cliente')`, customer);
    await run(
      `INSERT INTO ${table("vehicles")} (id, plate, plate_normalized) VALUES ($1,'AA-00-AA','AA00AA')`,
      vehicle,
    );
    await run(
      `INSERT INTO ${table("work_orders")}
        (id, number, customer_id, vehicle_id, status, received_at,
         labor_cents, parts_cents, discount_cents, net_cents, vat_cents, total_cents)
       VALUES
        ($1,'FO-ABERTA',$4,$5,'em_execucao',now(),0,0,0,0,0,0),
        ($2,'FO-ESPERA',$4,$5,'concluida',now(),0,0,0,0,0,0),
        ($3,'FO-FATURADA',$4,$5,'concluida',now(),0,0,0,0,0,0)`,
      openOrder,
      waitingOrder,
      billedOrder,
      customer,
      vehicle,
    );
    await run(
      `UPDATE ${table("work_orders")}
       SET billing_validated_at = now(), completed_at = now()
       WHERE id = $1`,
      billedOrder,
    );
    await run(
      `UPDATE ${table("work_orders")} SET completed_at = now() WHERE id = $1`,
      waitingOrder,
    );
  });

  afterAll(async () => {
    await close();
  });

  it("por defeito mostra o que falta faturar", async () => {
    const rows = await searchWorkOrders(context, undefined, { billing: "unbilled" });
    expect(rows.map((row) => row.number).sort()).toEqual(["FO-ABERTA", "FO-ESPERA"]);
  });

  it("mostra só as folhas já faturadas", async () => {
    const rows = await searchWorkOrders(context, undefined, { billing: "billed" });
    expect(rows.map((row) => row.number)).toEqual(["FO-FATURADA"]);
  });

  it("mantém a pesquisa de texto dentro do filtro de faturação", async () => {
    const waiting = await searchWorkOrders(context, "FO-ESPERA", { billing: "unbilled" });
    const billed = await searchWorkOrders(context, "FO-ESPERA", { billing: "billed" });
    expect(waiting.map((row) => row.number)).toEqual(["FO-ESPERA"]);
    expect(billed).toEqual([]);
  });

  it("filtra também pelo estado da folha", async () => {
    const open = await searchWorkOrders(context, undefined, {
      billing: "unbilled",
      status: "em_execucao",
    });
    const concluded = await searchWorkOrders(context, undefined, {
      billing: "unbilled",
      status: "concluida",
    });
    expect(open.map((row) => row.number)).toEqual(["FO-ABERTA"]);
    expect(concluded.map((row) => row.number)).toEqual(["FO-ESPERA"]);
  });
});
