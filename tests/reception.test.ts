import "dotenv/config";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  fillReception,
  newPlate,
  searchReception,
  similarCustomers,
  suggestedMechanic,
  type ReceptionData,
  type ReceptionMechanic,
} from "@/lib/reception";
import type { SessionContext } from "@/lib/session-context";
import type { ReceptionInput } from "@/modules/reception/service";

const TODAY = "2027-01-04";

describe("preenchimento da receção", () => {
  const mechanic = (
    id: string,
    change: Partial<ReceptionMechanic> = {},
  ): ReceptionMechanic => ({
    id, name: id, freeOn: TODAY, freeMinutes: 60, busy: false, jobs: 0, ...change,
  });
  const order = (id: string, vehicleId: string, change = {}) => ({
    id, number: `FO-${id}`, customerId: "ana", vehicleId, mechanicId: null, appointmentId: null,
    notes: null, damageNotes: null, promisedAt: "", received: false, services: ["Revisão"], ...change,
  });
  const data: ReceptionData = {
    customers: [
      { id: "ana", name: "Ana Conceição", nif: "123456789", phone: "912345678", email: null },
      { id: "rui", name: "Rui Dias", nif: null, phone: null, email: "rui@exemplo.pt" },
    ],
    vehicles: [
      { id: "clio", plate: "AA-12-BB", brand: "Renault", model: "Clio", mileage: 1, customerId: "ana" },
      { id: "golf", plate: "CC-34-DD", brand: "VW", model: "Golf", mileage: 1, customerId: "rui" },
    ],
    orders: [order("1", "clio", { mechanicId: "bia", notes: "Trava mal" })],
    appointments: [
      {
        id: "m1", date: TODAY, period: "manha", customerId: "rui", vehicleId: "golf",
        mechanicId: "caio", notes: "Cedo", services: [{ serviceId: "s1", name: "Óleo" }],
      },
    ],
  };
  const team = [mechanic("bia"), mechanic("caio"), mechanic("duda", { freeMinutes: 300 })];

  it("a folha preenche o cliente, o mecânico e as notas", () => {
    expect(fillReception("clio", data, TODAY, team, { orderId: "1" })).toMatchObject({
      customerId: "ana", orderId: "1", mechanicId: "bia", notes: "Trava mal", services: [],
    });
    // Escolher só a viatura chega, se tiver uma única folha por receber.
    expect(fillReception("clio", data, TODAY, team).orderId).toBe("1");
  });

  it("a marcação de hoje traz os serviços e o mecânico preferido", () => {
    expect(fillReception("golf", data, TODAY, team)).toMatchObject({
      customerId: "rui", orderId: "nova", appointmentId: "m1", mechanicId: "caio",
      services: [{ serviceId: "s1", description: "Óleo" }],
    });
  });

  it("não escolhe sozinha uma folha que já deu entrada", () => {
    const received = { ...data, orders: [order("1", "clio", { received: true })] };
    expect(fillReception("clio", received, TODAY, team).orderId).toBeNull();
  });

  it("uma só pesquisa encontra matrícula, cliente e folha, com ou sem acentos", () => {
    const kinds = (query: string) =>
      searchReception(query, data, TODAY).map((hit) => `${hit.kind}:${hit.id}`);
    expect(kinds("aa12")).toEqual(["folha:1", "viatura:clio"]);
    expect(kinds("conceicao")).toEqual(["folha:1", "viatura:clio", "cliente:ana"]);
    expect(kinds("")).toEqual(["marcacao:m1", "folha:1"]);
    expect(newPlate("ee56ff", data.vehicles)).toBe("EE56FF");
    expect(newPlate("aa-12-bb", data.vehicles)).toBeNull();
  });

  it("avisa de clientes com o mesmo contacto", () => {
    const found = (draft: object) =>
      similarCustomers({ nif: "", phone: "", email: "", ...draft }, data.customers).map((c) => c.id);
    expect(found({ phone: "+351 912 345 678" })).toEqual(["ana"]);
    expect(found({ email: "RUI@exemplo.pt" })).toEqual(["rui"]);
    expect(found({})).toEqual([]);
  });

  it("sugere quem está livre mais cedo e não está a meio de um serviço", () => {
    expect(
      suggestedMechanic([
        mechanic("ocupado", { busy: true, freeMinutes: 400 }),
        mechanic("amanha", { freeOn: "2027-01-05", freeMinutes: 480 }),
        mechanic("livre", { freeMinutes: 90 }),
      ])?.id,
    ).toBe("livre");
    expect(suggestedMechanic([mechanic("cheio", { freeOn: null })])).toBeNull();
  });
});

describe.skipIf(!process.env.DATABASE_URL)("dar entrada de uma viatura", () => {
  let service: typeof import("@/modules/reception/service");
  let repo: typeof import("@/modules/reception/repo");
  let context: SessionContext;
  let other: SessionContext;
  let query: <T>(sql: string, ...values: unknown[]) => Promise<T[]>;
  let close = async () => {};
  const bia = randomUUID();
  const caio = randomUUID();
  const oil = randomUUID();

  const table = (name: string, ref = context) => `"${ref.schemaName}"."${name}"`;
  const counts = async () =>
    (
      await query<{ c: number; v: number; w: number }>(
        `SELECT (SELECT count(*)::int FROM ${table("customers")}) AS c,
                (SELECT count(*)::int FROM ${table("vehicles")}) AS v,
                (SELECT count(*)::int FROM ${table("work_orders")}) AS w`,
      )
    )[0];

  function input(change: {
    vehicle?: Partial<ReceptionInput["vehicle"]>;
    customer?: Partial<ReceptionInput["customer"]>;
  } & Partial<Omit<ReceptionInput, "vehicle" | "customer">>): ReceptionInput {
    const { vehicle, customer, ...rest } = change;
    return service.receptionSchema.parse({
      workOrderId: null,
      appointmentId: null,
      changeOwner: false,
      mechanicId: null,
      mileageIn: "1000",
      receivedAt: `${TODAY}T09:00`,
      promisedAt: "",
      services: [{ serviceId: oil, description: "", quantity: 1, unitPrice: null }],
      damageNotes: "",
      notes: "",
      captureId: null,
      seen: [],
      ...rest,
      vehicle: { id: null, plate: "", vin: "", brand: "", model: "", year: "", fuel: "", ...vehicle },
      customer: {
        id: null, name: "", nif: "", phone: "", email: "", address: "", postalCode: "", city: "",
        ...customer,
      },
    });
  }

  beforeAll(async () => {
    const { prisma } = await import("@/lib/db");
    const schema = await import("@/lib/workshop-schema");
    service = await import("@/modules/reception/service");
    repo = await import("@/modules/reception/repo");
    query = (sql, ...values) => prisma.$queryRawUnsafe(sql, ...values);
    const make = async () => {
      const workshopId = randomUUID();
      const schemaName = schema.schemaNameForWorkshop(workshopId);
      await schema.ensureWorkshopSchema(prisma, workshopId, schemaName);
      return {
        workshopId, schemaName, userId: randomUUID(), tenantId: randomUUID(), timezone: "Europe/Lisbon",
      } as unknown as SessionContext;
    };
    [context, other] = await Promise.all([make(), make()]);
    close = async () => {
      for (const ref of [context, other]) {
        await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${ref.schemaName}" CASCADE`);
      }
      await prisma.$disconnect();
    };
    await query(
      `INSERT INTO ${table("mechanics")} (id, name) VALUES ($1::uuid,'Bia'),($2::uuid,'Caio')`, bia, caio,
    );
    await query(
      `INSERT INTO ${table("service_catalog")} (id, code, name, default_duration_minutes, default_price_cents, vat_rate)
       VALUES ($1::uuid,'OLEO','Mudança de óleo',60,4500,23)`, oil,
    );
  }, 30_000);
  afterAll(() => close());

  it("cria cliente, viatura e folha numa só operação", async () => {
    const result = await service.receiveVehicle(
      context,
      input({
        vehicle: { plate: "aa12bb", brand: "Renault" },
        customer: { name: "Ana Costa", phone: "912 345 678" },
        mechanicId: bia,
        services: [
          { serviceId: oil, description: "", quantity: 1, unitPrice: null },
          { serviceId: null, description: "Ver barulho", quantity: 1, unitPrice: null },
        ],
      }),
    );
    expect(result.created).toEqual({ customer: true, vehicle: true, workOrder: true });
    const data = await repo.loadReceptionData(context, TODAY);
    expect(data.vehicles).toMatchObject([
      { plate: "AA-12-BB", mileage: 1000, customerId: result.customerId },
    ]);
    expect(data.orders).toMatchObject([
      { received: true, mechanicId: bia, services: ["Mudança de óleo", "Ver barulho"] },
    ]);
  });

  it("um segundo envio não abre outra folha nem cria outra viatura", async () => {
    const before = await counts();
    const payload = input({
      vehicle: { plate: "CC34DD" },
      customer: { name: "Rui Dias", phone: "933333333" },
    });
    const results = await Promise.allSettled([
      service.receiveVehicle(context, payload),
      service.receiveVehicle(context, payload),
    ]);
    expect(results.filter((item) => item.status === "fulfilled")).toHaveLength(1);
    expect(await counts()).toEqual({ c: before.c + 1, v: before.v + 1, w: before.w + 1 });
  });

  it("se um serviço falhar, não fica cliente nem viatura", async () => {
    const before = await counts();
    await expect(
      service.receiveVehicle(
        context,
        input({
          vehicle: { plate: "EE56FF" },
          customer: { name: "Eva Reis" },
          services: [{ serviceId: randomUUID(), description: "x", quantity: 1, unitPrice: null }],
        }),
      ),
    ).rejects.toThrow("catálogo");
    expect(await counts()).toEqual(before);
  });

  it("pede decisão antes de repetir cliente, mudar de dono ou abrir segunda folha", async () => {
    const data = await repo.loadReceptionData(context, TODAY);
    const ana = data.customers.find((item) => item.name === "Ana Costa")!;
    const rui = data.customers.find((item) => item.name === "Rui Dias")!;
    const clio = data.vehicles.find((item) => item.customerId === ana.id)!;
    const open = data.orders.filter((item) => item.vehicleId === clio.id).map((item) => item.id);
    const receive = (change: Parameters<typeof input>[0]) =>
      service.receiveVehicle(context, input(change));

    await expect(
      receive({ vehicle: { plate: "GG78HH" }, customer: { name: "Outra", phone: "912345678" } }),
    ).rejects.toThrow("Ana Costa");
    await expect(receive({ vehicle: { id: clio.id }, customer: { id: rui.id }, seen: open }))
      .rejects.toThrow("outro cliente");
    await expect(receive({ vehicle: { id: clio.id }, customer: { id: ana.id } }))
      .rejects.toThrow("já tem a folha");
    await expect(receive({ vehicle: { id: clio.id }, customer: { id: ana.id }, seen: open }))
      .resolves.toMatchObject({ created: { workOrder: true, vehicle: false, customer: false } });
  });

  it("recebe uma folha já aberta sem mexer nos serviços", async () => {
    const before = await counts();
    const data = await repo.loadReceptionData(context, TODAY);
    const order = data.orders[0];
    await service.receiveVehicle(
      context,
      input({
        workOrderId: order.id,
        vehicle: { id: order.vehicleId },
        customer: { id: order.customerId },
        mechanicId: caio,
        services: [],
      }),
    );
    expect(await counts()).toEqual(before);
    const after = (await repo.loadReceptionData(context, TODAY)).orders.find((o) => o.id === order.id);
    expect(after).toMatchObject({ mechanicId: caio, services: order.services });
    await expect(
      service.receiveVehicle(other, input({
        workOrderId: order.id, vehicle: { id: order.vehicleId }, customer: { id: order.customerId },
      })),
    ).rejects.toThrow("não encontrada");
  });

  it("conta horário, ausências e trabalho já marcado de cada mecânico", async () => {
    const find = async () => {
      const list = await repo.loadReceptionMechanics(context, TODAY, 8 * 60);
      return { list, bia: list.find((m) => m.id === bia)!, caio: list.find((m) => m.id === caio)! };
    };
    await query(`DELETE FROM ${table("work_orders")}`);
    const free = await find();
    expect(free.bia.freeOn).toBe(TODAY);
    expect(free.bia.freeMinutes).toBe(free.caio.freeMinutes);

    const vehicleId = (await repo.loadReceptionData(context, TODAY)).vehicles[0].id;
    await query(
      `INSERT INTO ${table("work_schedules")}
         (id, vehicle_id, mechanic_id, work_date, period, title, duration_minutes, status)
       VALUES ($1::uuid,$2::uuid,$3::uuid,$4::date,'manha','Trabalho',60,'planeado')`,
      randomUUID(), vehicleId, bia, TODAY,
    );
    const planned = await find();
    expect(planned.bia.freeMinutes).toBe(free.bia.freeMinutes - 60);
    expect(suggestedMechanic(planned.list)?.id).toBe(caio);

    await query(
      `INSERT INTO ${table("mechanic_absences")} (id, mechanic_id, kind, starts_at, ends_at)
       VALUES ($1::uuid,$2::uuid,'ferias','2027-01-04T00:00:00Z','2027-01-04T23:59:00Z')`,
      randomUUID(), caio,
    );
    const absent = await find();
    expect(absent.caio.freeOn).toBe("2027-01-05");
    expect(suggestedMechanic(absent.list)?.id).toBe(bia);
  });
});
