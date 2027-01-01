import "dotenv/config";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { sanitizeExtraction, type RawExtraction } from "@/lib/capture";
import { PERMISSIONS } from "@/lib/permissions";
import type { SessionContext } from "@/lib/session-context";
import type { ConfirmInput } from "@/modules/capture/service";

describe.skipIf(!process.env.DATABASE_URL)("importação da captura inteligente", () => {
  let service: typeof import("@/modules/capture/service");
  let a: SessionContext;
  let b: SessionContext;
  let filesDir = "";
  let query: <T>(sql: string, ...values: unknown[]) => Promise<T[]>;
  let close = async () => {};
  let shade = 0;

  const table = (context: SessionContext, name: string) => `"${context.schemaName}"."${name}"`;
  const count = async (context: SessionContext, name: string) =>
    (await query<{ n: number }>(`SELECT count(*)::int AS n FROM ${table(context, name)}`))[0].n;
  const counts = async (context = a) => ({
    customers: await count(context, "customers"),
    vehicles: await count(context, "vehicles"),
    orders: await count(context, "work_orders"),
  });

  /** Cada imagem é diferente, para não cair na reutilização de ficheiros repetidos. */
  const photo = () => {
    shade += 1;
    return sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: shade, g: 90, b: 90 } },
    })
      .png()
      .toBuffer();
  };
  const sure = (value: string) => ({ value, confidence: 0.95 });

  async function capture(raw: RawExtraction, context = a, bytes?: Buffer) {
    const { id } = await service.createCapture(
      context,
      { bytes: bytes ?? (await photo()), origin: "folhas" },
      async () => ({ extraction: sanitizeExtraction(raw), provider: "teste", notice: null }),
    );
    return id;
  }

  function input(
    captureId: string,
    change: {
      customer?: Partial<ConfirmInput["customer"]>;
      vehicle?: Partial<ConfirmInput["vehicle"]>;
      order?: Partial<ConfirmInput["order"]>;
    } & Partial<Pick<ConfirmInput, "reviewed" | "seen" | "changeOwner" | "allowRepeat">>,
  ): ConfirmInput {
    const { customer, vehicle, order, ...rest } = change;
    return service.confirmSchema.parse({
      captureId,
      customer: { mode: "novo", id: null, fillMissing: false, draft: {}, ...customer },
      vehicle: { mode: "novo", id: null, fillMissing: false, draft: {}, ...vehicle },
      order: {
        mode: "nova",
        id: null,
        draft: { status: "recebida" },
        services: [{ serviceId: null, description: "Revisão", quantity: 1, unitPrice: 50 }],
        parts: [],
        ...order,
      },
      reviewed: [],
      seen: [],
      changeOwner: false,
      allowRepeat: false,
      ...rest,
    });
  }

  beforeAll(async () => {
    filesDir = await mkdtemp(path.join(tmpdir(), "garavio-captura-"));
    vi.stubEnv("FILES_DIR", filesDir);
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const { prisma } = await import("@/lib/db");
    const schema = await import("@/lib/workshop-schema");
    service = await import("@/modules/capture/service");
    query = (sql, ...values) => prisma.$queryRawUnsafe(sql, ...values);
    const contexts = await Promise.all(
      ["A", "B"].map(async (name) => {
        const workshopId = randomUUID();
        const schemaName = schema.schemaNameForWorkshop(workshopId);
        await schema.ensureWorkshopSchema(prisma, workshopId, schemaName);
        return {
          userId: randomUUID(),
          workshopId,
          schemaName,
          tenantId: randomUUID(),
          workshopName: name,
          timezone: "Europe/Lisbon",
          permissions: Object.values(PERMISSIONS),
        } as unknown as SessionContext;
      }),
    );
    [a, b] = contexts;
    close = async () => {
      for (const { schemaName } of contexts) {
        await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
      }
      await prisma.$disconnect();
      await rm(filesDir, { recursive: true, force: true });
      vi.unstubAllEnvs();
    };
  }, 30_000);

  afterAll(() => close());

  const ana = { name: "Ana Costa", nif: "123456789", phone: "912345678" };
  const clio = { plate: "AA-12-BB", brand: "Renault", mileage: "90000" };

  it("cria cliente, veículo e folha de uma vez, com o original anexado", async () => {
    const [service1] = await query<{ id: string }>(
      `INSERT INTO ${table(a, "service_catalog")} (id, code, name, default_duration_minutes, default_price_cents, vat_rate)
       VALUES ($1,'OLEO','Mudança de óleo',60,4500,23) RETURNING id`,
      randomUUID(),
    );
    const id = await capture({
      vehicle: { plate: sure(clio.plate), brand: sure(clio.brand), mileage: sure(clio.mileage) },
      customer: { name: sure(ana.name), nif: sure(ana.nif), phone: sure(ana.phone) },
    });
    const result = await service.confirmCapture(
      a,
      input(id, {
        customer: { draft: ana },
        vehicle: { draft: clio },
        order: {
          draft: { status: "recebida", complaints: "Barulho a travar" },
          services: [{ serviceId: service1.id, description: "troca oleo", quantity: 1, unitPrice: null }],
          parts: [{ description: "Filtro", quantity: 2, unitPrice: 10, vatRate: 23 }],
        },
      }),
    );
    expect(result.created).toEqual({ customer: true, vehicle: true, workOrder: true });
    const [order] = await query<Record<string, unknown>>(
      `SELECT * FROM ${table(a, "work_orders")} WHERE id = $1`,
      result.workOrderId,
    );
    expect(order).toMatchObject({
      customer_id: result.customerId,
      vehicle_id: result.vehicleId,
      status: "recebida",
      mileage_in: 90000,
      // 45,00 € do catálogo + 2 × 10,00 €, mais 23% de IVA.
      total_cents: 7995,
    });
    expect(order.notes).toContain("Barulho a travar");
    for (const name of ["vehicle_photos", "work_order_photos"]) expect(await count(a, name)).toBe(1);
    const [customer] = await query<Record<string, unknown>>(
      `SELECT * FROM ${table(a, "customers")} WHERE id = $1`,
      result.customerId,
    );
    expect(customer).toMatchObject({ mobile: "912345678", operational_consent: false });
  });

  it("encontra as fichas existentes e recusa criar repetidas", async () => {
    const matches = await service.findMatches(
      a,
      { plate: "aa12bb" },
      { phone: "+351 912 345 678" },
    );
    expect(matches.vehicles).toHaveLength(1);
    expect(matches.customers[0].matchedBy).toEqual(expect.arrayContaining(["phone", "owner"]));

    const before = await counts();
    const id = await capture({});
    await expect(
      service.confirmCapture(a, input(id, { customer: { draft: ana }, vehicle: { draft: clio } })),
    ).rejects.toMatchObject({ matches: { vehicles: [{ id: matches.vehicles[0].id }] } });
    expect(await counts()).toEqual(before);
  });

  it("associa a ficha existente e completa só o que falta", async () => {
    const { vehicles, customers } = await service.findMatches(a, clio, ana);
    const id = await capture({});
    await service.confirmCapture(
      a,
      input(id, {
        customer: {
          mode: "existente",
          id: customers[0].id,
          fillMissing: true,
          draft: { ...ana, name: "Outro Nome", email: "ana@exemplo.pt" },
        },
        vehicle: {
          mode: "existente",
          id: vehicles[0].id,
          fillMissing: true,
          draft: { ...clio, brand: "Dacia", model: "Clio" },
        },
        order: { mode: "nenhuma" },
      }),
    );
    const again = await service.findMatches(a, clio, ana);
    expect(again.customers[0].values).toMatchObject({ name: "Ana Costa", email: "ana@exemplo.pt" });
    expect(again.vehicles[0].values).toMatchObject({ brand: "Renault", model: "Clio" });
  });

  it("dois cliques ao mesmo tempo abrem uma só folha", async () => {
    const before = await counts();
    const id = await capture({});
    const payload = input(id, {
      customer: { draft: { name: "Rui Dias", phone: "933333333" } },
      vehicle: { draft: { plate: "CC-34-DD", mileage: "1000" } },
    });
    const results = await Promise.all([1, 2, 3].map(() => service.confirmCapture(a, payload)));
    expect(new Set(results.map((item) => item.workOrderId)).size).toBe(1);
    expect(results.filter((item) => !item.repeated)).toHaveLength(1);
    expect(await counts()).toEqual({
      customers: before.customers + 1,
      vehicles: before.vehicles + 1,
      orders: before.orders + 1,
    });
  });

  it("duas capturas diferentes da mesma matrícula não criam dois veículos", async () => {
    const before = await counts();
    const ids = [await capture({}), await capture({})];
    const results = await Promise.allSettled(
      ids.map((id) =>
        service.confirmCapture(
          a,
          input(id, {
            customer: { draft: { name: "Eva Reis", nif: "509442013" } },
            vehicle: { draft: { plate: "EE-56-FF", mileage: "1000" } },
          }),
        ),
      ),
    );
    expect(results.filter((item) => item.status === "fulfilled")).toHaveLength(1);
    expect((await counts()).vehicles).toBe(before.vehicles + 1);
  });

  it("se a folha falhar, não fica cliente nem veículo", async () => {
    const before = await counts();
    const id = await capture({});
    await expect(
      service.confirmCapture(
        a,
        input(id, {
          customer: { draft: { name: "Zé Lima", phone: "966666666" } },
          vehicle: { draft: { plate: "GG-78-HH", mileage: "1000" } },
          order: {
            services: [{ serviceId: randomUUID(), description: "x", quantity: 1, unitPrice: 1 }],
          },
        }),
      ),
    ).rejects.toThrow("já não existe no catálogo");
    expect(await counts()).toEqual(before);
  });

  it("não grava uma leitura incerta que o operador não confirmou", async () => {
    const id = await capture({ vehicle: { plate: { value: "II-90-JJ", confidence: 0.4 } } });
    const change = {
      customer: { mode: "nenhum" as const },
      vehicle: { draft: { plate: "II-90-JJ" } },
      order: { mode: "nenhuma" as const },
    };
    await expect(service.confirmCapture(a, input(id, change))).rejects.toThrow("Matrícula");
    await expect(
      service.confirmCapture(a, input(id, { ...change, reviewed: ["vehicle.plate"] })),
    ).resolves.toMatchObject({ created: { vehicle: true } });
  });

  it("o mesmo ficheiro só abre segunda folha com confirmação", async () => {
    const bytes = await photo();
    const make = async () => {
      const { vehicles, customers } = await service.findMatches(a, { plate: "CC-34-DD" }, {});
      return {
        customer: { mode: "existente" as const, id: customers[0].id },
        vehicle: { mode: "existente" as const, id: vehicles[0].id, draft: { mileage: "2000" } },
        seen: vehicles[0].openOrders.map((order) => order.id),
      };
    };
    await service.confirmCapture(a, input(await capture({}, a, bytes), await make()));
    const second = await capture({}, a, bytes);
    await expect(
      service.confirmCapture(a, input(second, await make())),
    ).rejects.toMatchObject({ repeatedOrder: { number: expect.any(String) } });
    await expect(
      service.confirmCapture(a, input(second, { ...(await make()), allowRepeat: true })),
    ).resolves.toMatchObject({ created: { workOrder: true } });
  });

  it("guarda o original mesmo quando não se consegue ler nada", async () => {
    const { id } = await service.createCapture(a, { bytes: await photo(), origin: "veiculos" });
    const draft = await service.captureFormDraft(a, id, "vehicle_id");
    expect(draft).toMatchObject({ captureId: id, vehicleId: null, vehicle: { plate: null } });
    const [row] = await query<Record<string, unknown>>(
      `SELECT status, notice, storage_key FROM ${table(a, "smart_captures")} WHERE id = $1`,
      id,
    );
    expect(row.status).toBe("processada");
    expect(row.notice).toContain("guardado");
    expect(row.storage_key).toBeTruthy();
  }, 90_000);

  it("anexa o original às fichas criadas nos formulários normais, uma vez a cada", async () => {
    const id = await capture({});
    const formData = new FormData();
    formData.set("captureId", id);
    const { vehicles, customers } = await service.findMatches(a, clio, ana);
    const before = await count(a, "vehicle_photos");
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const customerId = customers[0].id;
    await service.linkCaptureFromForm(a, formData, { customerId, vehicleId: null, workOrderId: null });
    const link = { customerId, vehicleId: vehicles[0].id, workOrderId: null };
    await service.linkCaptureFromForm(a, formData, link);
    await service.linkCaptureFromForm(a, formData, link);
    log.mockRestore();
    expect(await count(a, "vehicle_photos")).toBe(before + 1);
    expect(await service.captureFormDraft(a, id, "vehicle_id")).toBeNull();
    expect(await service.captureFormDraft(a, id, "work_order_id")).toMatchObject({ customerId });
  });

  it("recusa ficheiros que não são imagem nem PDF e respeita o limite da oficina", async () => {
    await expect(capture({}, a, Buffer.from("<html>"))).rejects.toThrow("JPEG");
    await expect(capture({}, a, Buffer.alloc(8 * 1024 * 1024 + 1))).rejects.toThrow("8 MB");
    vi.stubEnv("CAPTURE_DAILY_LIMIT", "1");
    await expect(capture({})).rejects.toThrow("limite");
    // O limite de uma oficina não conta para a outra.
    await expect(capture({}, b)).resolves.toBeTruthy();
    vi.stubEnv("CAPTURE_DAILY_LIMIT", "200");
  });

  it("uma oficina não vê nem usa nada da outra", async () => {
    const id = await capture({});
    expect(await service.findMatches(b, clio, ana)).toEqual({ customers: [], vehicles: [] });
    expect(await service.captureFormDraft(b, id, "vehicle_id")).toBeNull();
    await expect(
      service.confirmCapture(b, input(id, { customer: { draft: ana }, vehicle: { draft: clio } })),
    ).rejects.toThrow("Captura não encontrada");
    const { vehicles } = await service.findMatches(a, clio, {});
    await expect(
      service.confirmCapture(
        b,
        input(await capture({}, b), {
          customer: { draft: ana },
          vehicle: { mode: "existente", id: vehicles[0].id },
        }),
      ),
    ).rejects.toThrow("Veículo não encontrado");
    expect(await counts(b)).toEqual({ customers: 0, vehicles: 0, orders: 0 });
  });
});
