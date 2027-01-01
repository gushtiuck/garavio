import "dotenv/config";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionContext } from "@/lib/session-context";

vi.mock("@/modules/capture/local", () => ({
  extractLocally: async () => ({
    provider: "tesseract-local",
    raw: { documentType: "matricula", vehicle: { plate: { value: "AA-12-BB", confidence: 0.5 } } },
  }),
}));

const MODEL = "gemini-3.8-flash";
const field = { value: null, confidence: 0 };
const fields = (...keys: string[]) => Object.fromEntries(keys.map((key) => [key, field]));
const answer = () =>
  Response.json({
    modelVersion: MODEL,
    candidates: [
      {
        finishReason: "STOP",
        content: {
          parts: [
            {
              text: JSON.stringify({
                documentType: "dua",
                typeConfidence: 0.9,
                vehicle: {
                  ...fields("vin", "brand", "model", "year", "fuel", "mileage"),
                  plate: { value: "CC-34-DD", confidence: 0.99 },
                },
                customer: fields("name", "nif", "phone", "email", "address", "postalCode", "city"),
                order: fields("date", "complaints", "notes", "status"),
                services: [],
                parts: [],
                warnings: ["Canto <b>cortado</b>."],
              }),
            },
          ],
        },
      },
    ],
  });

describe.skipIf(!process.env.DATABASE_URL)("captura com a Gemini, por oficina", () => {
  let service: typeof import("@/modules/capture/service");
  let settings: typeof import("@/modules/capture/gemini-settings");
  let prisma: typeof import("@/lib/db").prisma;
  let a: SessionContext;
  let b: SessionContext;
  let filesDir = "";
  let shade = 0;
  let tenantId = "";
  const request = vi.fn<typeof fetch>();

  const photo = () => {
    shade += 1;
    return sharp({
      create: { width: 32, height: 32, channels: 3, background: { r: shade, g: 20, b: 20 } },
    })
      .png()
      .toBuffer();
  };
  const send = (context: SessionContext, bytes: Buffer, idempotencyKey?: string) =>
    service.createCapture(context, { bytes, origin: "veiculos", idempotencyKey });
  const row = async (context: SessionContext, id: string) =>
    (
      await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `SELECT status, provider, notice, storage_key, document_type
         FROM "${context.schemaName}".smart_captures WHERE id = $1::uuid`,
        id,
      )
    )[0];
  const used = async (context: SessionContext) =>
    (await settings.getGeminiSettings(context.workshopId, context.timezone)).usedToday;
  const on = { enabled: true, model: MODEL, timeoutSeconds: 5, dailyLimit: 50 };

  beforeAll(async () => {
    filesDir = await mkdtemp(path.join(tmpdir(), "garavio-gemini-"));
    vi.stubEnv("FILES_DIR", filesDir);
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("GEMINI_API_KEY", "chave-de-teste");
    vi.stubGlobal("fetch", request);
    ({ prisma } = await import("@/lib/db"));
    const schema = await import("@/lib/workshop-schema");
    service = await import("@/modules/capture/service");
    settings = await import("@/modules/capture/gemini-settings");
    const suffix = randomUUID().slice(0, 8);
    const tenant = await prisma.tenant.create({
      data: { name: `Teste Gemini ${suffix}`, slug: `teste-gemini-${suffix}` },
    });
    tenantId = tenant.id;
    [a, b] = await Promise.all(
      ["A", "B"].map(async (name) => {
        const workshopId = randomUUID();
        const schemaName = schema.schemaNameForWorkshop(workshopId);
        await prisma.workshop.create({ data: { id: workshopId, tenantId, name, schemaName } });
        await schema.ensureWorkshopSchema(prisma, workshopId, schemaName);
        return {
          userId: null,
          workshopId,
          schemaName,
          tenantId,
          workshopName: name,
          timezone: "Europe/Lisbon",
          permissions: [],
        } as unknown as SessionContext;
      }),
    );
  }, 60_000);

  beforeEach(async () => {
    request.mockReset().mockImplementation(async () => answer());
    await settings.saveGeminiSettings(a.workshopId, on);
  });

  afterAll(async () => {
    for (const context of [a, b]) {
      if (context) {
        await prisma.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${context.schemaName}" CASCADE`);
      }
    }
    if (tenantId) {
      await prisma.auditLog.deleteMany({ where: { tenantId } });
      await prisma.tenant.delete({ where: { id: tenantId } });
    }
    await prisma.$disconnect();
    await rm(filesDir, { recursive: true, force: true });
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("guarda a leitura e mostra os avisos já limpos", async () => {
    const { id } = await send(a, await photo());
    const saved = await row(a, id);
    expect(saved).toMatchObject({ status: "processada", provider: MODEL, document_type: "dua" });
    expect(saved.notice).toMatch(/^A confirmar: Canto/);
    expect(saved.notice).not.toMatch(/[<>]/);
  });

  it("não paga duas vezes pelo mesmo ficheiro, mas não o partilha entre oficinas", async () => {
    const bytes = await photo();
    const before = await used(a);
    const first = await send(a, bytes);
    expect(await send(a, bytes)).toEqual({ id: first.id, reused: true });
    expect(request).toHaveBeenCalledTimes(1);
    expect(await used(a)).toBe(before + 1);

    await settings.saveGeminiSettings(b.workshopId, on);
    const other = await send(b, bytes);
    expect(other.reused).toBe(false);
    expect(other.id).not.toBe(first.id);
    expect(request).toHaveBeenCalledTimes(2);
    expect(await used(b)).toBe(1);
    expect(await row(b, first.id)).toBeUndefined();
  });

  it("lê uma só vez dois envios ao mesmo tempo", async () => {
    const bytes = await photo();
    request.mockImplementation(async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      return answer();
    });
    const results = await Promise.all([send(a, bytes), send(a, bytes)]);
    expect(results[0].id).toBe(results[1].id);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("a chave do envio devolve a mesma captura e recusa outro ficheiro", async () => {
    const key = randomUUID();
    const bytes = await photo();
    request.mockImplementation(async () => new Response("{}", { status: 400 }));
    expect(await send(a, bytes, key)).toEqual({ id: key, reused: false });
    expect(await send(a, bytes, key)).toEqual({ id: key, reused: true });
    expect(request).toHaveBeenCalledTimes(1);
    await expect(send(a, await photo(), key)).rejects.toThrow(/outro ficheiro/);
    // A mesma chave noutra oficina é outro envio.
    expect(await send(b, bytes, key)).toEqual({ id: key, reused: false });
  });

  it("com a Gemini em baixo guarda o original, abre o rascunho e regista o motivo", async () => {
    request.mockImplementation(async () => new Response("{}", { status: 403 }));
    const { id } = await send(a, await photo());
    const saved = await row(a, id);
    expect(saved).toMatchObject({ status: "processada", provider: "tesseract-local" });
    expect(saved.storage_key).toBeTruthy();
    expect(saved.notice).toContain("chave da IA foi recusada");
    const log = await prisma.auditLog.findFirst({
      where: { workshopId: a.workshopId, action: "capture.ai_failed", entityId: id },
    });
    expect(log?.metadata).toEqual({
      provider: "gemini",
      reason: "chave_recusada",
      attempts: 1,
      status: 403,
    });
  });

  it("recupera uma leitura interrompida, uma só vez", async () => {
    const { id } = await send(a, await photo());
    await prisma.$executeRawUnsafe(
      `UPDATE "${a.schemaName}".smart_captures
       SET status = 'a_processar', provider = NULL, created_at = now() - interval '10 minutes'
       WHERE id = $1::uuid`,
      id,
    );
    request.mockClear();
    await Promise.all([service.resumeStaleCaptures(a), service.resumeStaleCaptures(a)]);
    expect(request).toHaveBeenCalledTimes(1);
    expect(await row(a, id)).toMatchObject({ status: "processada", provider: MODEL });
  });

  it("cada oficina tem o seu interruptor e o seu limite", async () => {
    await settings.saveGeminiSettings(b.workshopId, { ...on, enabled: false });
    const off = await send(b, await photo());
    expect((await row(b, off.id)).provider).toBe("tesseract-local");
    expect(request).not.toHaveBeenCalled();

    await settings.saveGeminiSettings(a.workshopId, { ...on, dailyLimit: (await used(a)) + 2 });
    const allowed = await Promise.all(
      Array.from({ length: 6 }, () => settings.reserveGeminiRequest(a.workshopId, a.timezone)),
    );
    expect(allowed.filter(Boolean)).toHaveLength(2);
    const over = await send(a, await photo());
    expect((await row(a, over.id)).notice).toContain("limite diário");
    expect(request).not.toHaveBeenCalled();
  });
});
