import { createHash } from "node:crypto";
import type { TemplateVariables } from "@/lib/communications";

export const WHATSAPP_LANGUAGE = "pt_PT";

/** Valores de exemplo que a Meta exige para analisar cada texto. */
const SAMPLES: Record<keyof TemplateVariables, string> = {
  cliente: "Ana Silva",
  matricula: "AA-00-AA",
  oficina: "Oficina Central",
  data: "15/01/2027",
  periodo: "Manhã",
  orcamento: "ORC-00001",
  folha: "FO-00001",
  estado: "Pronto",
};

export type WhatsappMessageTemplate = {
  name: string;
  language: string;
  parameters: Array<{ name: string; text: string }>;
};

/** Número internacional só com algarismos. Sem indicativo, assume Portugal. */
export function whatsappNumber(value: string | null | undefined) {
  const trimmed = value?.trim() ?? "";
  const digits = trimmed.replace(/\D/g, "");
  let number = digits;
  if (trimmed.startsWith("+")) {
    number = digits;
  } else if (digits.startsWith("00")) {
    number = digits.slice(2);
  } else if (/^[29]\d{8}$/.test(digits)) {
    number = `351${digits}`;
  } else if (!/^351[29]\d{8}$/.test(digits)) {
    return null;
  }
  return /^[1-9]\d{7,14}$/.test(number) ? number : null;
}

export function whatsappLink(recipient: string | null, body: string) {
  const number = whatsappNumber(recipient);
  return number
    ? `https://wa.me/${number}?text=${encodeURIComponent(body)}`
    : null;
}

function templateVariables(body: string) {
  const names = new Set<keyof TemplateVariables>();
  for (const [, key] of body.matchAll(/\{([a-z]+)\}/gi)) {
    const name = key.toLowerCase();
    if (name in SAMPLES) {
      names.add(name as keyof TemplateVariables);
    }
  }
  return [...names];
}

/** O nome muda com o texto: um texto editado precisa de nova aprovação da Meta. */
export function whatsappTemplateName(eventKey: string, body: string) {
  const hash = createHash("sha256")
    .update(body.trim())
    .digest("hex")
    .slice(0, 8);
  return `garavio_${eventKey}_${hash}`;
}

/** Pedido de aprovação de um texto, no formato da Meta. */
export function whatsappTemplateRequest(eventKey: string, body: string) {
  const variables = templateVariables(body);
  const text = body
    .trim()
    .replace(/\{([a-z]+)\}/gi, (match, key: string) =>
      key.toLowerCase() in SAMPLES ? `{{${key.toLowerCase()}}}` : match,
    );
  return {
    name: whatsappTemplateName(eventKey, body),
    language: WHATSAPP_LANGUAGE,
    category: "UTILITY",
    parameter_format: "NAMED",
    components: [
      {
        type: "BODY",
        text,
        ...(variables.length > 0
          ? {
              example: {
                body_text_named_params: variables.map((name) => ({
                  param_name: name,
                  example: SAMPLES[name],
                })),
              },
            }
          : {}),
      },
    ],
  };
}

/** Dados guardados com a mensagem para a poder enviar pela API. */
export function whatsappMessageTemplate(
  eventKey: string,
  body: string,
  variables: TemplateVariables,
): WhatsappMessageTemplate {
  return {
    name: whatsappTemplateName(eventKey, body),
    language: WHATSAPP_LANGUAGE,
    parameters: templateVariables(body).map((name) => ({
      name,
      // A Meta recusa valores vazios e quebras de linha.
      text: variables[name]?.replace(/\s+/g, " ").trim() || "—",
    })),
  };
}
