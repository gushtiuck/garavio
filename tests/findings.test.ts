import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { hasPermission, ROLE_PERMISSIONS, type PermissionCode } from "@/lib/permissions";
import type { SessionContext } from "@/lib/session-context";

const session = vi.hoisted(() => ({ context: null as unknown }));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: async () => undefined }));
vi.mock("@/lib/realtime", () => ({ publishWorkshopChange: () => undefined }));
vi.mock("@/lib/session-context", () => ({
  requirePermission: async (permission: PermissionCode) => {
    const context = session.context as SessionContext;
    if (!hasPermission(context.permissions, permission)) {
      throw new Error("Sem permissão.");
    }
    return context;
  },
}));

describe.skipIf(!process.env.DATABASE_URL)("decisão das notas do mecânico", () => {
  const workshopId = randomUUID();
  const customer = randomUUID();
  const vehicle = randomUUID();
  const mechanic = randomUUID();
  const appointment = randomUUID();
  const order = randomUUID();
  let close = async () => {};
  let run: (sql: string, ...values: unknown[]) => Promise<unknown>;
  let query: <T>(sql: string, ...values: unknown[]) => Promise<T[]>;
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
      permissions: ROLE_PERMISSIONS.RECECIONISTA!,
    } as SessionContext;
    session.context = context;
    table = (name) => schema.workshopTable(schemaName, name);
    run = (sql, ...values) => prisma.$executeRawUnsafe(sql, ...values);
    query = (sql, ...values) => prisma.$queryRawUnsafe(sql, ...values);
    close = async () => {
      await run(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
      await prisma.$disconnect();
    };
    await run(`INSERT INTO ${table("customers")} (id, name) VALUES ($1,'Cliente')`, customer);
    await run(
      `INSERT INTO ${table("vehicles")} (id, plate, plate_normalized) VALUES ($1,'AZ-85-NI','AZ85NI')`,
      vehicle,
    );
    await run(`INSERT INTO ${table("mechanics")} (id, name) VALUES ($1,'Gonçalo')`, mechanic);
    await run(
      `INSERT INTO ${table("appointments")}
        (id, customer_id, vehicle_id, appointment_date, period, status, preferred_mechanic_id)
       VALUES ($1,$2,$3,'2027-01-20','manha','concluida',$4)`,
      appointment,
      customer,
      vehicle,
      mechanic,
    );
    await run(
      `INSERT INTO ${table("work_orders")}
        (id, number, customer_id, vehicle_id, appointment_id, mechanic_id, status, received_at, completed_at,
         labor_cents, parts_cents, discount_cents, net_cents, vat_cents, total_cents)
       VALUES ($1,'FO-TEST',$2,$3,$4,$5,'concluida',now(),now(),0,0,0,0,0,0)`,
      order,
      customer,
      vehicle,
      appointment,
      mechanic,
    );
    await run(
      `INSERT INTO ${table("work_order_services")}
        (id, work_order_id, description, quantity, estimated_minutes, labor_cents, parts_cents,
         discount_cents, vat_rate, net_cents, vat_cents, total_cents, sort_order, status)
       VALUES ($1,$2,'Óleo',1,45,1000,0,0,23,1000,230,1230,0,'concluido')`,
      randomUUID(),
      order,
    );
  });

  afterAll(() => close());

  async function note(description: string) {
    const { insertFinding } = await import("@/modules/findings/repo");
    return insertFinding(context, {
      appointmentId: appointment,
      mechanicId: mechanic,
      description,
    });
  }

  function form(values: Record<string, string>) {
    const data = new FormData();
    for (const [key, value] of Object.entries(values)) data.set(key, value);
    return data;
  }

  it("não deixa o mecânico decidir a nota", async () => {
    const { decideFindingAction } = await import("@/modules/findings/actions");
    const id = await note("alinhar os faróis");
    session.context = { ...context, permissions: ROLE_PERMISSIONS.MECANICO! };
    await expect(
      decideFindingAction(form({ id, decision: "recusado" })),
    ).rejects.toThrow();
    session.context = context;
  });

  it("recusa e próxima revisão não acrescentam serviço", async () => {
    const { decideFindingAction } = await import("@/modules/findings/actions");
    const refused = await note("recusar isto");
    expect(await decideFindingAction(form({ id: refused, decision: "recusado" }))).toEqual({
      ok: true,
    });
    const later = await note("para a próxima");
    expect(
      await decideFindingAction(form({ id: later, decision: "proxima_revisao" })),
    ).toEqual({ ok: true });
    const services = await query<{ description: string }>(
      `SELECT description FROM ${table("work_order_services")} WHERE work_order_id = $1`,
      order,
    );
    expect(services.map((item) => item.description)).toEqual(["Óleo"]);
    const { listDeferredFindings, listOpenFindings } = await import("@/modules/findings/repo");
    expect((await listOpenFindings(context)).map((item) => item.description)).not.toContain(
      "para a próxima",
    );
    expect((await listDeferredFindings(context, vehicle)).map((item) => item.description)).toContain(
      "para a próxima",
    );
  });

  it("quando o cliente aprova, o extra e as peças entram na folha e o trabalho reabre", async () => {
    const { decideFindingAction } = await import("@/modules/findings/actions");
    const id = await note("alinhar os faróis");
    const data = form({
      id,
      decision: "aprovado",
      serviceDescription: "Alinhar os faróis",
      estimatedMinutes: "30",
      laborPrice: "25",
    });
    data.set("partDescription", "Lâmpada");
    data.set("partQuantity", "2");
    data.set("partPrice", "8");
    expect(await decideFindingAction(data)).toEqual({ ok: true });

    const services = await query<{ description: string; status: string }>(
      `SELECT description, status FROM ${table("work_order_services")}
       WHERE work_order_id = $1 ORDER BY sort_order`,
      order,
    );
    expect(services).toEqual([
      { description: "Óleo", status: "concluido" },
      { description: "Alinhar os faróis", status: "pendente" },
    ]);
    const parts = await query<{ description: string }>(
      `SELECT description FROM ${table("work_order_parts")} WHERE work_order_id = $1`,
      order,
    );
    expect(parts.map((item) => item.description)).toContain("Lâmpada");
    const folha = await query<{ status: string; total_cents: number }>(
      `SELECT status, total_cents FROM ${table("work_orders")} WHERE id = $1`,
      order,
    );
    expect(folha[0]?.status).toBe("em_execucao");
    expect(folha[0]?.total_cents).toBeGreaterThan(1230);
    const booking = await query<{ status: string }>(
      `SELECT status FROM ${table("appointments")} WHERE id = $1`,
      appointment,
    );
    expect(booking[0]?.status).toBe("em_execucao");
  });
});
