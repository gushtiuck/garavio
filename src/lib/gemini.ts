import { z } from "zod";

/** Modelos estáveis que leem imagem e PDF. Pode escrever-se outro no painel. */
export const GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.8-flash",
] as const;

/** Modelos rápidos a que se recorre quando o escolhido está lento ou sobrecarregado. */
export const GEMINI_FALLBACKS = ["gemini-3.5-flash-lite", "gemini-3.1-flash-lite"] as const;

export const GEMINI_DEFAULTS = {
  enabled: false,
  model: "gemini-3.5-flash-lite",
  timeoutSeconds: 15,
  dailyLimit: 200,
} as const;

/** O nome do modelo entra no endereço do pedido: só aceita o formato dos modelos Gemini. */
export const geminiSettingsSchema = z.object({
  enabled: z.boolean(),
  model: z
    .string()
    .trim()
    .max(80, "O nome do modelo é demasiado longo.")
    .regex(/^gemini-[a-z0-9]+(?:[.-][a-z0-9]+)*$/, "Indique um modelo Gemini, por exemplo gemini-3.5-flash-lite."),
  timeoutSeconds: z.coerce
    .number("O tempo limite deve ser um número.")
    .int("O tempo limite deve ser um número inteiro.")
    .min(5, "O tempo limite deve estar entre 5 e 60 segundos.")
    .max(60, "O tempo limite deve estar entre 5 e 60 segundos."),
  dailyLimit: z.coerce
    .number("O limite de pedidos deve ser um número.")
    .int("O limite de pedidos deve ser um número inteiro.")
    .min(1, "O limite deve estar entre 1 e 10 000 pedidos por dia.")
    .max(10_000, "O limite deve estar entre 1 e 10 000 pedidos por dia."),
});
export type GeminiSettingsInput = z.infer<typeof geminiSettingsSchema>;
