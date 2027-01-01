import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import {
  compressImage,
  extractionInstructions,
  type ExtractionProvider,
} from "@/modules/capture/provider";

const DEFAULT_MODEL = "claude-opus-5-6";
const TIMEOUT_MS = 60_000;

const confidence = z.enum(["alta", "media", "baixa"]);
const field = z.object({ value: z.string().nullable(), confidence });
const line = z.object({
  description: z.string(),
  quantity: z.number(),
  unitPrice: z.number().nullable(),
  confidence,
});

const outputSchema = z.object({
  documentType: z.enum(["matricula", "vin", "dua", "folha_obra", "desconhecido"]),
  typeConfidence: confidence,
  vehicle: z.object({
    plate: field,
    vin: field,
    brand: field,
    model: field,
    year: field,
    fuel: field,
    mileage: field,
  }),
  customer: z.object({
    name: field,
    nif: field,
    phone: field,
    email: field,
    address: field,
    postalCode: field,
    city: field,
  }),
  order: z.object({
    date: field,
    complaints: field,
    notes: field,
    status: field,
  }),
  services: z.array(line),
  parts: z.array(line),
});

const SYSTEM = extractionInstructions({
  types: {
    plate: "matricula",
    vin: "vin",
    dua: "dua",
    workOrder: "folha_obra",
    unknown: "desconhecido",
  },
  medium: '"media"',
  confidence:
    '"alta" se cada carácter se lê sem dúvida; "media" se algum carácter ou palavra pode estar errado; "baixa" se é um palpite. Um campo a null leva "baixa".',
});

const CONFIDENCE = { alta: 0.95, media: 0.65, baixa: 0.35 } as const;

/** Sem chave, nenhum documento sai do servidor. */
export function isAiConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

async function contentBlock(
  bytes: Buffer,
  mimeType: string,
): Promise<Anthropic.Beta.BetaContentBlockParam> {
  if (mimeType === "application/pdf") {
    return {
      type: "document",
      source: {
        type: "base64",
        media_type: "application/pdf",
        data: bytes.toString("base64"),
      },
    };
  }
  const image = await compressImage(bytes);
  return {
    type: "image",
    source: { type: "base64", media_type: "image/jpeg", data: image.toString("base64") },
  };
}

let client: Anthropic | null = null;

export const claudeExtractionProvider: ExtractionProvider = {
  name: "anthropic",
  extract: extractWithClaude,
};

async function extractWithClaude(bytes: Buffer, mimeType: string) {
  client ??= new Anthropic({ timeout: TIMEOUT_MS, maxRetries: 1 });
  const response = await client.beta.messages.parse({
    model: process.env.CAPTURE_AI_MODEL?.trim() || DEFAULT_MODEL,
    max_tokens: 16_000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM,
    output_config: { effort: "medium", format: betaZodOutputFormat(outputSchema) },
    messages: [
      {
        role: "user",
        content: [
          await contentBlock(bytes, mimeType),
          { type: "text", text: "Extrai os dados deste ficheiro." },
        ],
      },
    ],
  });
  if (response.stop_reason !== "end_turn" || !response.parsed_output) {
    throw new Error(`A IA não devolveu dados utilizáveis (${response.stop_reason}).`);
  }

  const read = <T extends Record<string, z.infer<typeof field>>>(group: T) =>
    Object.fromEntries(
      Object.entries(group).map(([key, item]) => [
        key,
        { value: item.value, confidence: CONFIDENCE[item.confidence] },
      ]),
    );
  const lines = (items: z.infer<typeof line>[]) =>
    items.map((item) => ({ ...item, confidence: CONFIDENCE[item.confidence] }));
  const output = response.parsed_output;
  return {
    provider: response.model,
    warnings: [],
    raw: {
      documentType: output.documentType,
      typeConfidence: CONFIDENCE[output.typeConfidence],
      vehicle: read(output.vehicle),
      customer: read(output.customer),
      order: read(output.order),
      services: lines(output.services),
      parts: lines(output.parts),
    },
  };
}
