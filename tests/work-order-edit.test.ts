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

describe.skipIf(!process.env.DATABASE_URL)("folha de obra e notas para a próxima visita", () => {
  const workshopId = randomUUID();
  const customer = randomUUID();
  const vehicle = randomUUID();
  const mechanic = randomUUID();
  const firstAppointment = randomUUID();
  const secondAppointment = randomUUID();
  const firstOrder = randomUUID();
  const secondOrder = randomUUID();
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
       VALUES ($1,$2,$3,'2027-01-20','manha','entregue',$4)`,
      firstAppointment,
      customer,
      vehicle,
      mechanic,
    );
    await run(
      `INSERT INTO ${table("work_orders")}
        (id, number, customer_id, vehicle_id, appointment_id, mechanic_id, status, received_at, completed_at, delivered_at,
         labor_cents, parts_cents, discount_cents, net_cents, vat_cents, total_cents)
       VALUES ($1,'FO-OLD',$2,$3,$4,$5,'concluida',now(),now(),now(),1000,0,0,1000,230,1230)`,
      firstOrder,
      customer,
      vehicle,
      firstAppointment,
      mechanic,
    );
    await run(
      `INSERT INTO ${table("work_order_services")}
        (id, work_order_id, description, quantity, estimated_minutes, labor_cents, parts_cents,
         discount_cents, vat_rate, net_cents, vat_cents, total_cents, sort_order, status)
       VALUES ($1,$2,'Óleo',1,45,1000,0,0,23,1000,230,1230,0,'concluido')`,
      randomUUID(),
      firstOrder,
    );
    await run(
      `INSERT INTO ${table("appointments")}
        (id, customer_id, vehicle_id, appointment_date, period, status, preferred_mechanic_id)
       VALUES ($1,$2,$3,'2027-02-10','manha','veiculo_recebido',$4)`,
      secondAppointment,
      customer,
      vehicle,
      mechanic,
    );
    await run(
      `INSERT INTO ${table("work_orders")}
        (id, number, customer_id, vehicle_id, appointment_id, mechanic_id, status, received_at,
         labor_cents, parts_cents, discount_cents, net_cents, vat_cents, total_cents)
       VALUES ($1,'FO-NEW',$2,$3,$4,$5,'recebida',now(),0,0,0,0,0,0)`,
      secondOrder,
      customer,
      vehicle,
      secondAppointment,
      mechanic,
    );
  });

  afterAll(() => close());

  function form(values: Record<string, string>) {
    const data = new FormData();
    for (const [key, value] of Object.entries(values)) data.set(key, value);
    return data;
  }

  it("a receção acrescenta serviço e peça numa folha aberta", async () => {
    const { addWorkOrderPartAction, addWorkOrderServiceAction } = await import(
      "@/modules/work-orders/actions"
    );
    expect(
      await addWorkOrderServiceAction(
        form({
          workOrderId: secondOrder,
          description: "Alinhar os faróis",
          estimatedMinutes: "30",
          laborPrice: "25",
        }),
      ),
    ).toEqual({ ok: true });
    expect(
      await addWorkOrderPartAction(
        form({
          workOrderId: secondOrder,
          description: "Lâmpada",
          quantity: "2",
          unitPrice: "8",
          vatRate: "23",
        }),
      ),
    ).toEqual({ ok: true });

    const services = await query<{ description: string; status: string }>(
      `SELECT description, status FROM ${table("work_order_services")} WHERE work_order_id = $1`,
      secondOrder,
    );
    expect(services).toEqual([{ description: "Alinhar os faróis", status: "pendente" }]);
    const parts = await query<{ description: string }>(
      `SELECT description FROM ${table("work_order_parts")} WHERE work_order_id = $1`,
      secondOrder,
    );
    expect(parts.map((item) => item.description)).toContain("Lâmpada");
  });

  it("a nota adiada aparece na visita seguinte e o extra entra na folha nova", async () => {
    const { insertFinding, listDeferredFindings } = await import("@/modules/findings/repo");
    const { decideFindingAction } = await import("@/modules/findings/actions");
    const id = await insertFinding(context, {
      appointmentId: firstAppointment,
      mechanicId: mechanic,
      description: "verificar escovas",
    });
    expect(
      await decideFindingAction(form({ id, decision: "proxima_revisao" })),
    ).toEqual({ ok: true });
    expect(
      (await listDeferredFindings(context, vehicle)).map((item) => item.description),
    ).toContain("verificar escovas");

    const data = form({
      id,
      decision: "aprovado",
      serviceDescription: "Trocar as escovas",
      estimatedMinutes: "15",
      laborPrice: "10",
    });
    expect(await decideFindingAction(data)).toEqual({ ok: true });

    const onNew = await query<{ description: string }>(
      `SELECT description FROM ${table("work_order_services")} WHERE work_order_id = $1`,
      secondOrder,
    );
    expect(onNew.map((item) => item.description)).toContain("Trocar as escovas");
    const onOld = await query<{ description: string }>(
      `SELECT description FROM ${table("work_order_services")} WHERE work_order_id = $1`,
      firstOrder,
    );
    expect(onOld.map((item) => item.description)).toEqual(["Óleo"]);
  });
});
