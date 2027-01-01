import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { sanitizeExtraction } from "@/lib/capture";
import { geminiSettingsSchema } from "@/lib/gemini";
import { GeminiExtractionProvider, parseGeminiResponse, pingGemini } from "@/modules/capture/gemini";

const KEY = "chave-de-teste";
const MODEL = "gemini-3.8-flash";
const empty = { value: null, confidence: 0 };
const sure = (value: string, confidence = 0.97) => ({ value, confidence });

function output(change: Record<string, unknown> = {}) {
  return {
    documentType: "work_order",
    typeConfidence: 0.95,
    vehicle: {
      plate: sure("aa 12 bb"),
      vin: sure("WVWZZZ1JZXW000001"),
      brand: sure("Renault"),
      model: empty,
      year: empty,
      fuel: empty,
      mileage: sure("123456", 0.5),
    },
    customer: {
      name: sure("Ana Costa"),
      nif: empty,
      phone: empty,
      email: empty,
      address: empty,
      postalCode: empty,
      city: empty,
    },
    order: { date: empty, complaints: empty, notes: empty, status: empty },
    services: [{ description: "Mudança de óleo", quantity: 1, unitPrice: 45, confidence: 0.9 }],
    parts: [],
    warnings: ["Quilómetros pouco legíveis."],
    ...change,
  };
}

const envelope = (text: string, finishReason = "STOP") => ({
  modelVersion: MODEL,
  candidates: [
    { finishReason, content: { parts: [{ text: "a pensar", thought: true }, { text }] } },
  ],
});
const ok = (data: unknown = output()) => Response.json(envelope(JSON.stringify(data)));
const fail = (status: number, body: unknown = {}, headers?: HeadersInit) =>
  Response.json(body, { status, headers });
const reasonOf = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return (error as { reason?: string }).reason;
  }
};

describe("resposta da Gemini", () => {
  it("valida o JSON e converte-o para os dados da captura", () => {
    const result = parseGeminiResponse(envelope(JSON.stringify(output())), MODEL);
    expect(result).toMatchObject({ provider: MODEL, warnings: ["Quilómetros pouco legíveis."] });
    const read = sanitizeExtraction(result.raw);
    expect(read.documentType).toBe("folha_obra");
    expect(read.vehicle.plate).toEqual({ value: "AA-12-BB", confidence: 0.97, issue: null });
    expect(read.vehicle.vin.issue).toBeNull();
    expect(read.vehicle.mileage.confidence).toBe(0.5);
    expect(read.services).toHaveLength(1);
  });

  it.each([
    ["plate", "matricula"],
    ["vin", "vin"],
    ["dua", "dua"],
    ["unknown", "desconhecido"],
  ])("traduz o tipo %s", (documentType, expected) => {
    const { raw } = parseGeminiResponse(envelope(JSON.stringify(output({ documentType }))), MODEL);
    expect(raw.documentType).toBe(expected);
  });

  it("assinala matrícula e VIN impossíveis, por mais confiança que tragam", () => {
    const vehicle = { ...output().vehicle, plate: sure("AAA-123"), vin: sure("WVWZZZ1JZXW00000O") };
    const { raw } = parseGeminiResponse(envelope(JSON.stringify(output({ vehicle }))), MODEL);
    const read = sanitizeExtraction(raw);
    expect(read.vehicle.plate.issue).toBeTruthy();
    expect(read.vehicle.vin.issue).toBeTruthy();
  });

  it.each([
    ["texto que não é JSON", "Aqui estão os dados:"],
    ["confiança acima de 1", JSON.stringify(output({ typeConfidence: 1.2 }))],
    ["tipo inventado", JSON.stringify(output({ documentType: "fatura" }))],
    ["campo a mais", JSON.stringify(output({ extra: true }))],
    ["campo em falta", JSON.stringify(output({ warnings: undefined }))],
  ])("recusa %s", (_name, text) => {
    expect(reasonOf(() => parseGeminiResponse(envelope(text), MODEL))).toBe("resposta_invalida");
  });

  it("distingue uma resposta bloqueada de uma cortada", () => {
    expect(reasonOf(() => parseGeminiResponse(envelope("", "SAFETY"), MODEL))).toBe("bloqueada");
    expect(
      reasonOf(() => parseGeminiResponse({ promptFeedback: { blockReason: "OTHER" } }, MODEL)),
    ).toBe("bloqueada");
    expect(reasonOf(() => parseGeminiResponse(envelope("{", "MAX_TOKENS"), MODEL))).toBe(
      "resposta_incompleta",
    );
  });
});

describe("pedidos à Gemini", () => {
  const request = vi.fn<typeof fetch>();
  const sleep = vi.fn(async () => {});
  const reserve = vi.fn(async () => true);
  let photo: Buffer;
  const extract = (bytes = photo, mime = "image/png") =>
    new GeminiExtractionProvider({ model: MODEL, timeoutMs: 5_000, reserve, sleep }).extract(
      bytes,
      mime,
    );

  beforeEach(async () => {
    vi.stubEnv("GEMINI_API_KEY", KEY);
    vi.stubGlobal("fetch", request);
    request.mockReset();
    sleep.mockClear();
    reserve.mockReset().mockResolvedValue(true);
    photo = await sharp({
      create: { width: 3000, height: 1000, channels: 3, background: "#ccc" },
    })
      .withExif({ IFD0: { Model: "Telemovel" } })
      .png()
      .toBuffer();
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("envia a imagem reduzida e a chave só no cabeçalho", async () => {
    request.mockResolvedValueOnce(ok());
    await extract();
    const [url, init] = request.mock.calls[0];
    expect(String(url)).toBe(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
    );
    expect(new Headers(init?.headers).get("x-goog-api-key")).toBe(KEY);
    expect(init?.redirect).toBe("error");
    expect(String(init?.body)).not.toContain(KEY);
    const body = JSON.parse(String(init?.body));
    const { mimeType, data } = body.contents[0].parts[0].inlineData;
    const sent = await sharp(Buffer.from(data, "base64")).metadata();
    expect(mimeType).toBe("image/jpeg");
    expect(sent).toMatchObject({ format: "jpeg", width: 2400 });
    expect(sent.exif).toBeUndefined();
    const { mimeType: format, schema } = body.generationConfig.responseFormat.text;
    expect(format).toBe("APPLICATION_JSON");
    expect(schema).toMatchObject({ type: "object", additionalProperties: false });
    expect(schema.required).toContain("warnings");
  });

  it("envia o PDF tal como está", async () => {
    request.mockResolvedValueOnce(ok());
    await extract(Buffer.from("%PDF-1.7"), "application/pdf");
    const body = JSON.parse(String(request.mock.calls[0][1]?.body));
    expect(body.contents[0].parts[0].inlineData).toEqual({
      mimeType: "application/pdf",
      data: Buffer.from("%PDF-1.7").toString("base64"),
    });
  });

  it("repete depois de 429 e 503 e conta cada tentativa", async () => {
    request
      .mockResolvedValueOnce(fail(429))
      .mockResolvedValueOnce(fail(503))
      .mockResolvedValueOnce(ok());
    await expect(extract()).resolves.toMatchObject({ provider: MODEL });
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(reserve).toHaveBeenCalledTimes(3);
  });

  it("desiste à terceira", async () => {
    request.mockImplementation(async () => fail(500));
    await expect(extract()).rejects.toMatchObject({
      reason: "indisponivel",
      attempts: 3,
      status: 500,
    });
  });

  it("muda para um modelo rápido quando o escolhido não responde a tempo", async () => {
    request
      .mockRejectedValueOnce(new DOMException("fora de tempo", "TimeoutError"))
      .mockResolvedValueOnce(ok());
    await expect(extract()).resolves.toMatchObject({ raw: { documentType: "folha_obra" } });
    expect(request.mock.calls.map(([url]) => String(url).match(/models\/(.*):/)?.[1])).toEqual([
      MODEL,
      "gemini-3.5-flash-lite",
    ]);
  });

  it("só repete uma vez um tempo esgotado", async () => {
    request.mockRejectedValue(new DOMException("fora de tempo", "TimeoutError"));
    await expect(extract()).rejects.toMatchObject({ reason: "tempo_esgotado", attempts: 2 });
  });

  it.each([
    [400, { error: { details: [{ reason: "API_KEY_INVALID" }] } }, "chave_recusada"],
    [403, {}, "chave_recusada"],
    [404, {}, "modelo_desconhecido"],
    [400, {}, "pedido_recusado"],
  ])("não repete um erro %i que não passa sozinho", async (status, body, reason) => {
    request.mockResolvedValueOnce(fail(status, body));
    await expect(extract()).rejects.toMatchObject({ reason, attempts: 1 });
  });

  it("para no limite da oficina sem contactar a Google", async () => {
    reserve.mockResolvedValue(false);
    await expect(extract()).rejects.toMatchObject({ reason: "limite_oficina", attempts: 0 });
    expect(request).not.toHaveBeenCalled();
  });

  it("nunca deixa a chave chegar à mensagem de erro", async () => {
    request.mockRejectedValue(new TypeError(`invalid header value ${KEY}`));
    const error = await extract().catch((failure: unknown) => failure);
    expect(error).toMatchObject({ reason: "rede", attempts: 3 });
    expect(JSON.stringify(error, Object.getOwnPropertyNames(error))).not.toContain(KEY);
  });

  it("testa a ligação sem gerar nada", async () => {
    request.mockResolvedValueOnce(
      Response.json({ supportedGenerationMethods: ["generateContent"] }),
    );
    await expect(pingGemini(MODEL)).resolves.toBeUndefined();
    const [url, init] = request.mock.calls[0];
    expect(String(url)).toMatch(new RegExp(`/models/${MODEL}$`));
    expect(init?.method).toBeUndefined();

    request.mockResolvedValueOnce(
      Response.json({ supportedGenerationMethods: ["embedContent"] }),
    );
    await expect(pingGemini(MODEL)).rejects.toMatchObject({ reason: "modelo_desconhecido" });
    request.mockResolvedValueOnce(fail(403));
    await expect(pingGemini(MODEL)).rejects.toMatchObject({ reason: "chave_recusada" });
  });
});

describe("definições da Gemini", () => {
  const valid = { enabled: true, model: MODEL, timeoutSeconds: "45", dailyLimit: "200" };

  it("aceita valores dentro dos limites", () => {
    expect(geminiSettingsSchema.parse(valid)).toMatchObject({ timeoutSeconds: 45, dailyLimit: 200 });
  });

  it.each([
    { model: "../files" },
    { model: "gemini-3.8-flash?key=x" },
    { model: "gpt-5" },
    { timeoutSeconds: "0" },
    { timeoutSeconds: "61" },
    { dailyLimit: "0" },
    { dailyLimit: "1.5" },
  ])("recusa %o", (change) => {
    expect(geminiSettingsSchema.safeParse({ ...valid, ...change }).success).toBe(false);
  });
});
