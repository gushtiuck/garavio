import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { canFollowOrder } from "@/lib/appointments";
import { PERMISSIONS } from "@/lib/permissions";
import type { SessionContext } from "@/lib/session-context";
import {
  openVisits,
  repairProgress,
  visitStep,
  type JourneyAppointment,
  type JourneyOrder,
  type JourneyService,
} from "@/lib/vehicle-journey";

const session = vi.hoisted(() => ({ context: null as unknown }));
const sent = vi.hoisted(() => [] as string[]);
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));
vi.mock("@/lib/audit", () => ({ writeAuditLog: async () => undefined }));
vi.mock("@/lib/session-context", () => ({
  requirePermission: async () => session.context,
}));
vi.mock("@/modules/communications/service", async (original) => ({
  ...(await original<object>()),
  notifyOperationalEvent: async (_: unknown, input: { eventKey: string }) => {
    sent.push(input.eventKey);
  },
}));

const TODAY = "2027-01-04";
const service = (change: Partial<JourneyService> = {}): JourneyService => ({
  id: "s", description: "Óleo", status: "pendente", mechanicId: null,
  estimatedMinutes: 60, seconds: 0, runningSince: null, runningBy: null, ...change,
});
const booking = (id: string, change: Partial<JourneyAppointment> = {}): JourneyAppointment => ({
  id, date: TODAY, period: "manha", status: "confirmada", customerId: "c",
  mechanicId: null, notes: null, services: [], ...change,
});
const order = (id: string, change: Partial<JourneyOrder> = {}): JourneyOrder => ({
  id, number: id, status: "recebida", appointmentId: null, customerId: "c", mechanicId: null,
  mechanicName: null, notes: null, damageNotes: null, mileageIn: 1, receivedAt: null,
  promisedAt: null, completedAt: null, deliveredAt: null, services: [service()], ...change,
});

describe("passos da visita", () => {
  it("segue a folha e, sem ela, a marcação", () => {
    expect(visitStep(booking("m"), null)).toBe("marcada");
    expect(visitStep(booking("m"), order("f", { status: "aberta" }))).toBe("marcada");
    expect(visitStep(booking("m", { status: "veiculo_recebido" }), null)).toBe("recebida");
    expect(visitStep(booking("m"), order("f"))).toBe("recebida");
    expect(visitStep(null, order("f", { status: "pausada" }))).toBe("reparacao");
    expect(visitStep(null, order("f", { services: [service({ status: "concluido" })] }))).toBe("reparacao");
    expect(visitStep(null, order("f", { status: "concluida" }))).toBe("pronta");
    expect(visitStep(null, order("f", { status: "concluida", deliveredAt: "x" }))).toBe("entregue");
    expect(visitStep(booking("m", { status: "entregue" }), order("f", { status: "concluida" }))).toBe("entregue");
  });

  it("mostra primeiro o que está na oficina e esquece o que já acabou", () => {
    const visits = openVisits(
      [
        booking("depois", { date: "2027-02-01" }),
        booking("breve", { date: "2027-01-10" }),
        booking("hoje"),
        booking("esquecida", { date: "2026-10-01" }),
        booking("cancelada", { status: "cancelada" }),
        booking("da-folha", { date: "2027-01-02" }),
      ],
      [
        order("pronta", { status: "concluida" }),
        order("entregue", { status: "concluida", deliveredAt: "x" }),
        order("dentro", { appointmentId: "da-folha" }),
      ],
      TODAY,
    );
    expect(visits.map((visit) => visit.id)).toEqual(["dentro", "hoje", "pronta", "breve", "depois"]);
    expect(visits.map((visit) => visit.needsReception)).toEqual([false, true, false, true, true]);
  });

  it("conta os serviços feitos e o tempo a decorrer", () => {
    const progress = repairProgress(
      [
        service({ status: "concluido", seconds: 600 }),
        service({ status: "em_execucao", seconds: 60, runningSince: "2027-01-04T10:00:00Z" }),
      ],
      new Date("2027-01-04T10:05:00Z"),
    );
    expect(progress).toMatchObject({ done: 1, total: 2, percent: 50, seconds: 960, allDone: false });
    expect(repairProgress([], new Date()).allDone).toBe(false);
  });

  it("a marcação só anda para a frente", () => {
    expect(canFollowOrder("confirmada", "veiculo_recebido")).toBe(true);
    expect(canFollowOrder("aguarda_pecas", "em_execucao")).toBe(true);
    expect(canFollowOrder("concluida", "em_execucao")).toBe(false);
    expect(canFollowOrder("em_execucao", "veiculo_recebido")).toBe(false);
    expect(canFollowOrder("cancelada", "entregue")).toBe(false);
  });
});

describe.skipIf(!process.env.DATABASE_URL)("da marcação à entrega", () => {
  let orders: typeof import("@/modules/work-orders/actions");
  let reception: typeof import("@/modules/reception/actions");
  let journey: typeof import("@/modules/vehicles/journey");
  let context: SessionContext;
  let query: <T>(sql: string, ...values: unknown[]) => Promise<T[]>;
  let close = async () => {};
  const [customer, vehicle, mechanic, oil] = Array.from({ length: 4 }, () => randomUUID()) as [
    string, string, string, string,
  ];
  const table = (name: string) => `"${context.schemaName}"."${name}"`;
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries(fields)) data.set(name, value);
    return data;
  };
  const current = async () => (await journey.loadVehicleVisits(context, vehicle, TODAY))[0];
  const book = async () => {
    const id = randomUUID();
    await query(
      `INSERT INTO ${table("appointments")} (id, customer_id, vehicle_id, appointment_date, period, status)
       VALUES ($1::uuid,$2::uuid,$3::uuid,$4::date,'manha','confirmada')`, id, customer, vehicle, TODAY,
    );
    return id;
  };
  const receive = (appointmentId: string | null, seen: string[] = []) =>
    reception.receiveVehicleAction({
      workOrderId: null, appointmentId, changeOwner: false, mechanicId: mechanic, mileageIn: "1000",
      receivedAt: new Date().toISOString(), promisedAt: "", damageNotes: "", notes: "", captureId: null,
      seen, services: [{ serviceId: oil, description: "", quantity: 1, unitPrice: null }],
      vehicle: { id: vehicle, plate: "", vin: "", brand: "", model: "", year: "", fuel: "" },
      customer: { id: customer, name: "", nif: "", phone: "", email: "", address: "", postalCode: "", city: "" },
    });

  beforeAll(async () => {
    const { prisma } = await import("@/lib/db");
    const schema = await import("@/lib/workshop-schema");
    orders = await import("@/modules/work-orders/actions");
    reception = await import("@/modules/reception/actions");
    journey = await import("@/modules/vehicles/journey");
    query = (sql, ...values) => prisma.$queryRawUnsafe(sql, ...values);
    const workshopId = randomUUID();
    const schemaName = schema.schemaNameForWorkshop(workshopId);
    await schema.ensureWorkshopSchema(prisma, workshopId, schemaName);
    context = {
      workshopId, schemaName, userId: randomUUID(), tenantId: randomUUID(),
      timezone: "Europe/Lisbon", permissions: Object.values(PERMISSIONS),
    } as unknown as SessionContext;
    session.context = context;
    close = async () => {
      await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
      await prisma.$disconnect();
    };
    await query(`INSERT INTO ${table("customers")} (id, name) VALUES ($1::uuid,'Ana')`, customer);
    await query(
      `INSERT INTO ${table("vehicles")} (id, plate, plate_normalized) VALUES ($1::uuid,'AA-12-BB','AA12BB')`, vehicle,
    );
    await query(
      `INSERT INTO ${table("vehicle_ownership")} (id, vehicle_id, customer_id, started_at)
       VALUES ($1::uuid,$2::uuid,$3::uuid,now())`, randomUUID(), vehicle, customer,
    );
    await query(`INSERT INTO ${table("mechanics")} (id, name) VALUES ($1::uuid,'Bia')`, mechanic);
    await query(
      `INSERT INTO ${table("service_catalog")} (id, code, name, default_duration_minutes, default_price_cents, vat_rate)
       VALUES ($1::uuid,'OLEO','Óleo',60,4500,23)`, oil,
    );
  }, 30_000);
  afterAll(() => close());

  it("a marcação acompanha a folha em cada passo e o cliente é avisado uma vez", async () => {
    const appointmentId = await book();
    expect(await current()).toMatchObject({ step: "marcada", needsReception: true });

    expect(await receive(appointmentId)).toHaveProperty("url");
    let visit = await current();
    expect(visit).toMatchObject({
      step: "recebida", needsReception: false, appointment: { id: appointmentId, status: "veiculo_recebido" },
    });
    const workOrderId = visit!.order!.id;
    const serviceId = visit!.order!.services[0]!.id;

    await orders.startWorkSessionAction(form({ serviceId, mechanicId: mechanic }));
    visit = await current();
    expect(visit).toMatchObject({
      step: "reparacao", appointment: { status: "em_execucao" },
      order: { services: [{ status: "em_execucao", runningBy: "Bia" }] },
    });
    expect(Date.parse(visit!.order!.services[0]!.runningSince!)).not.toBeNaN();

    expect(await orders.addWorkOrderNoteAction(form({ workOrderId, note: " Falta filtro " }))).toEqual({ ok: true });
    expect(await orders.addWorkOrderNoteAction(form({ workOrderId, note: " " }))).toHaveProperty("error");
    expect((await journey.loadVisitNotes(context, visit!)).notes).toMatchObject([{ text: "Falta filtro" }]);

    expect(await orders.deliverVehicleAction(form({ workOrderId }))).toHaveProperty("error");
    await orders.completeWorkServiceAction(form({ serviceId }));
    expect(await orders.completeWorkOrderAction(form({ id: workOrderId }))).toEqual({ ok: true });
    expect(await current()).toMatchObject({ step: "pronta", appointment: { status: "concluida" } });

    expect(await orders.deliverVehicleAction(form({ workOrderId }))).toEqual({ ok: true });
    expect(await orders.deliverVehicleAction(form({ workOrderId }))).toHaveProperty("error");
    expect(await current()).toBeUndefined();
    expect(sent).toEqual(["reparacao_iniciada", "reparacao_concluida", "veiculo_pronto", "veiculo_entregue"]);
  });

  it("também se entrega uma viatura que entrou sem marcação", async () => {
    sent.length = 0;
    await receive(null);
    const visit = await current();
    await orders.completeWorkServiceAction(form({ serviceId: visit!.order!.services[0]!.id }));
    await orders.completeWorkOrderAction(form({ id: visit!.order!.id }));
    await orders.deliverVehicleAction(form({ workOrderId: visit!.order!.id }));
    expect(await current()).toBeUndefined();
    expect(sent.filter((event) => event === "veiculo_entregue")).toHaveLength(1);
  });

  it("ao atualizar, as folhas antigas sem marcação não ficam à espera de entrega", async () => {
    const { prisma } = await import("@/lib/db");
    const { workshopOperationalStatements } = await import("@/lib/workshop-ddl");
    const migrate = async () => {
      for (const sql of workshopOperationalStatements(context.schemaName)) {
        await prisma.$executeRawUnsafe(sql);
      }
    };
    const delivered = () =>
      query<{ linked: boolean; done: boolean }>(
        `SELECT appointment_id IS NOT NULL AS linked, delivered_at IS NOT NULL AS done
         FROM ${table("work_orders")} ORDER BY created_at`,
      );
    await query(`ALTER TABLE ${table("work_orders")} DROP COLUMN delivered_at`);
    await migrate();
    expect(await delivered()).toEqual([{ linked: true, done: false }, { linked: false, done: true }]);
    // Uma nova atualização não entrega sozinha o que entretanto ficou pronto.
    await query(`UPDATE ${table("work_orders")} SET delivered_at = NULL`);
    await migrate();
    expect((await delivered()).some((item) => item.done)).toBe(false);
  });
});
