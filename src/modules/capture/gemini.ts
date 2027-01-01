import { z } from "zod";
import type { CaptureType } from "@/lib/capture";
import { GEMINI_FALLBACKS } from "@/lib/gemini";
import {
  compressImage,
  ExtractionError,
  extractionInstructions,
  type ExtractionFailure,
  type ExtractionProvider,
  type ProviderResult,
} from "@/modules/capture/provider";

const API = "https://generativelanguage.googleapis.com/v1beta/models";
const MAX_ATTEMPTS = 3;
const BACKOFF_MS = [300, 900];
const PING_TIMEOUT_MS = 10_000;

const confidence = z.number().min(0).max(1);
const field = z.strictObject({ value: z.string().nullable(), confidence });
const line = z.strictObject({
  description: z.string(),
  quantity: z.number(),
  unitPrice: z.number().nullable(),
  confidence,
});

export const geminiOutputSchema = z.strictObject({
  documentType: z.enum(["plate", "vin", "dua", "work_order", "unknown"]),
  typeConfidence: confidence,
  vehicle: z.strictObject({
    plate: field,
    vin: field,
    brand: field,
    model: field,
    year: field,
    fuel: field,
    mileage: field,
  }),
  customer: z.strictObject({
    name: field,
    nif: field,
    phone: field,
    email: field,
    address: field,
    postalCode: field,
    city: field,
  }),
  order: z.strictObject({
    date: field,
    complaints: field,
    notes: field,
    status: field,
  }),
  services: z.array(line),
  parts: z.array(line),
  warnings: z.array(z.string()),
});

const TYPES: Record<z.infer<typeof geminiOutputSchema>["documentType"], CaptureType> = {
  plate: "matricula",
  vin: "vin",
  dua: "dua",
  work_order: "folha_obra",
  unknown: "desconhecido",
};

const INSTRUCTIONS = `${extractionInstructions({
  types: {
    plate: "plate",
    vin: "vin",
    dua: "dua",
    workOrder: "work_order",
    unknown: "unknown",
  },
  medium: "0.65",
  confidence:
    "número de 0 a 1. Perto de 1 se cada carácter se lê sem dúvida; abaixo de 0.8 se algum carácter ou palavra pode estar errado; abaixo de 0.4 se é um palpite. Um campo a null leva 0.",
})}
- warnings: avisos curtos, em português de Portugal, sobre o que o operador deve confirmar (zona tapada, desfocada ou cortada, leituras contraditórias). Lista vazia se não houver nada a assinalar.`;

function responseSchema() {
  const schema: Record<string, unknown> = z.toJSONSchema(geminiOutputSchema);
  delete schema.$schema;
  return schema;
}

/** A chave só vive no servidor e só sai no cabeçalho do pedido à Google. */
function apiKey() {
  return process.env.GEMINI_API_KEY?.trim() ?? "";
}

export function isGeminiKeySet() {
  return apiKey() !== "";
}

type Options = {
  model: string;
  timeoutMs: number;
  /** Conta cada pedido pago; devolve falso quando a oficina já gastou os do dia. */
  reserve: () => Promise<boolean>;
  sleep?: (ms: number) => Promise<void>;
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Erro de rede ou tempo esgotado. O erro original não segue: pode citar os cabeçalhos. */
function transportFailure(error: unknown): ExtractionFailure {
  const name = error instanceof Error ? error.name : "";
  return name === "TimeoutError" || name === "AbortError" ? "tempo_esgotado" : "rede";
}

function statusFailure(status: number, body: string): ExtractionFailure {
  if (status === 429) return "quota";
  if (status >= 500) return "indisponivel";
  if (status === 401 || status === 403 || body.includes("API_KEY_INVALID")) return "chave_recusada";
  if (status === 404) return "modelo_desconhecido";
  return "pedido_recusado";
}

const RETRYABLE: ReadonlySet<ExtractionFailure> = new Set([
  "quota",
  "indisponivel",
  "tempo_esgotado",
  "rede",
]);

const envelope = z.object({
  modelVersion: z.string().optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
  candidates: z
    .array(
      z.object({
        finishReason: z.string().optional(),
        content: z
          .object({
            parts: z
              .array(z.object({ text: z.string().optional(), thought: z.boolean().optional() }))
              .optional(),
          })
          .optional(),
      }),
    )
    .optional(),
});

const BLOCKED = new Set(["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"]);

/** Do corpo da resposta aos dados validados. Qualquer desvio do esquema é recusado por inteiro. */
export function parseGeminiResponse(body: unknown, model: string): ProviderResult {
  const response = envelope.safeParse(body);
  if (!response.success) throw new ExtractionError("resposta_invalida");
  const candidate = response.data.candidates?.[0];
  if (response.data.promptFeedback?.blockReason || BLOCKED.has(candidate?.finishReason ?? "")) {
    throw new ExtractionError("bloqueada");
  }
  if (candidate?.finishReason !== "STOP") throw new ExtractionError("resposta_incompleta");

  const text = (candidate.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? "")
    .join("");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new ExtractionError("resposta_invalida");
  }
  const parsed = geminiOutputSchema.safeParse(json);
  if (!parsed.success) throw new ExtractionError("resposta_invalida");
  const { documentType, warnings, ...data } = parsed.data;
  return {
    provider: response.data.modelVersion || model,
    raw: { ...data, documentType: TYPES[documentType] },
    warnings,
  };
}

export class GeminiExtractionProvider implements ExtractionProvider {
  readonly name = "gemini";

  constructor(private readonly options: Options) {}

  async extract(bytes: Buffer, mimeType: string): Promise<ProviderResult> {
    const isPdf = mimeType === "application/pdf";
    const data = isPdf ? bytes : await compressImage(bytes);
    const payload = JSON.stringify({
      systemInstruction: { parts: [{ text: INSTRUCTIONS }] },
      contents: [
        {
          role: "user",
          parts: [
            {
              inlineData: {
                mimeType: isPdf ? "application/pdf" : "image/jpeg",
                data: data.toString("base64"),
              },
            },
            { text: "Extrai os dados deste ficheiro." },
          ],
        },
      ],
      generationConfig: {
        maxOutputTokens: 16_384,
        responseFormat: { text: { mimeType: "APPLICATION_JSON", schema: responseSchema() } },
      },
    });

    // Cada modelo tem a sua carga e a sua quota: repetir noutro resolve mais do que esperar.
    const models = [...new Set([this.options.model, ...GEMINI_FALLBACKS])];
    for (let attempt = 1; ; attempt += 1) {
      const model = models[Math.min(attempt, models.length) - 1];
      if (!(await this.options.reserve())) {
        throw new ExtractionError("limite_oficina", attempt - 1);
      }
      const result = await this.attempt(model, payload);
      if ("body" in result) {
        try {
          return parseGeminiResponse(result.body, model);
        } catch (error) {
          const reason = error instanceof ExtractionError ? error.reason : "resposta_invalida";
          throw new ExtractionError(reason, attempt, 200);
        }
      }
      // Um segundo tempo esgotado já fez o operador esperar demais.
      const limit = result.reason === "tempo_esgotado" ? 2 : MAX_ATTEMPTS;
      if (!RETRYABLE.has(result.reason) || attempt >= limit) {
        throw new ExtractionError(result.reason, attempt, result.status);
      }
      await (this.options.sleep ?? defaultSleep)(BACKOFF_MS[attempt - 1] + Math.random() * 200);
    }
  }

  private async attempt(
    model: string,
    payload: string,
  ): Promise<{ body: unknown } | { reason: ExtractionFailure; status: number | null }> {
    try {
      const response = await fetch(`${API}/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": apiKey() },
        body: payload,
        cache: "no-store",
        // Um desvio levaria o documento e a chave para outro endereço.
        redirect: "error",
        signal: AbortSignal.timeout(this.options.timeoutMs),
      });
      const text = await response.text();
      if (!response.ok) {
        return {
          reason: statusFailure(response.status, text),
          status: response.status,
        };
      }
      try {
        return { body: JSON.parse(text) };
      } catch {
        return { reason: "resposta_invalida", status: response.status };
      }
    } catch (error) {
      return { reason: transportFailure(error), status: null };
    }
  }
}

/** Confirma a chave e o modelo sem enviar documentos nem gastar geração. */
export async function pingGemini(model: string) {
  let response: Response;
  let text: string;
  try {
    response = await fetch(`${API}/${model}`, {
      headers: { "x-goog-api-key": apiKey() },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    });
    text = await response.text();
  } catch (error) {
    throw new ExtractionError(transportFailure(error), 1);
  }
  if (!response.ok) {
    throw new ExtractionError(statusFailure(response.status, text), 1, response.status);
  }
  const info = z
    .object({ supportedGenerationMethods: z.array(z.string()).optional() })
    .safeParse(safeJson(text));
  if (!info.success) throw new ExtractionError("resposta_invalida", 1, response.status);
  const methods = info.data.supportedGenerationMethods;
  if (methods && !methods.includes("generateContent")) {
    throw new ExtractionError("modelo_desconhecido", 1, response.status);
  }
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}
