import { communicationEventLabel } from "@/lib/communications";
import { prisma } from "@/lib/db";
import { decryptSecret } from "@/lib/secret-box";
import {
  WHATSAPP_LANGUAGE,
  whatsappNumber,
  whatsappTemplateRequest,
  type WhatsappMessageTemplate,
} from "@/lib/whatsapp";
import type {
  NotificationPayload,
  NotificationProvider,
  NotificationSendResult,
} from "@/modules/communications/providers";

// A variável só serve para testar contra um servidor simulado.
const GRAPH_URL =
  process.env.WHATSAPP_GRAPH_URL?.trim() || "https://graph.facebook.com/v27.0";
const TIMEOUT_MS = 15_000;

export type WhatsappConnection = {
  phoneNumberId: string;
  businessAccountId: string;
  /** null quando o token guardado já não se consegue ler. */
  accessToken: string | null;
  active: boolean;
};

export async function getWhatsappConnection(
  workshopId: string,
): Promise<WhatsappConnection | null> {
  const row = await prisma.whatsappConnection.findUnique({
    where: { workshopId },
  });
  if (!row) {
    return null;
  }
  return {
    phoneNumberId: row.phoneNumberId,
    businessAccountId: row.businessAccountId,
    accessToken: decryptSecret(row.accessTokenEncrypted),
    active: row.active,
  };
}

type GraphError = {
  error?: {
    message?: string;
    code?: number;
    error_user_msg?: string;
    error_data?: { details?: string };
  };
};

function graphErrorMessage(status: number, body: GraphError) {
  const code = body.error?.code;
  if (status === 401 || code === 190) {
    return "A Meta recusou o token de acesso. Gere um novo e guarde-o em Definições.";
  }
  if (code === 132001) {
    return "O texto desta mensagem ainda não está aprovado pela Meta. Peça a aprovação em Definições.";
  }
  const detail =
    body.error?.error_user_msg ??
    body.error?.error_data?.details ??
    body.error?.message;
  return `Erro da Meta (${code ?? status})${detail ? `: ${detail}` : "."}`;
}

async function graphRequest<T>(
  connection: WhatsappConnection,
  path: string,
  body?: unknown,
): Promise<T> {
  if (!connection.accessToken) {
    throw new Error(
      "Não foi possível ler o token guardado. Volte a colá-lo em Definições.",
    );
  }
  let response: Response;
  try {
    response = await fetch(`${GRAPH_URL}/${path}`, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: `Bearer ${connection.accessToken}`,
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new Error("Não foi possível contactar a Meta.");
  }
  const data = (await response.json().catch(() => ({}))) as T & GraphError;
  if (!response.ok || data.error) {
    throw new Error(graphErrorMessage(response.status, data));
  }
  return data;
}

export const WHATSAPP_UNAVAILABLE =
  "O envio automático por WhatsApp não está ativo. Pode abrir cada mensagem no WhatsApp ou ativar o envio em Definições.";

export class WhatsappCloudProvider implements NotificationProvider {
  id = "whatsapp-cloud";
  channel = "whatsapp" as const;

  constructor(private readonly connection: WhatsappConnection) {}

  isAvailable() {
    return this.connection.active;
  }

  unavailableMessage() {
    return WHATSAPP_UNAVAILABLE;
  }

  async send(payload: NotificationPayload): Promise<NotificationSendResult> {
    const result = {
      ok: false,
      provider: this.id,
      externalId: null,
      unavailable: false,
    };
    if (!this.isAvailable()) {
      return { ...result, error: this.unavailableMessage(), unavailable: true };
    }
    const to = whatsappNumber(payload.recipient);
    if (!to) {
      return {
        ...result,
        error: `O número ${payload.recipient} não é válido para o WhatsApp.`,
        unavailable: true,
      };
    }
    if (!payload.whatsappTemplate) {
      return {
        ...result,
        error:
          "Esta mensagem é anterior à ligação à Meta. Use o botão para a abrir no WhatsApp.",
        unavailable: true,
      };
    }

    const { name, language, parameters } = payload.whatsappTemplate;
    try {
      const data = await graphRequest<{ messages?: Array<{ id?: string }> }>(
        this.connection,
        `${this.connection.phoneNumberId}/messages`,
        {
          messaging_product: "whatsapp",
          recipient_type: "individual",
          to,
          type: "template",
          template: {
            name,
            language: { code: language },
            ...(parameters.length > 0
              ? {
                  components: [
                    {
                      type: "body",
                      parameters: parameters.map((item) => ({
                        type: "text",
                        parameter_name: item.name,
                        text: item.text,
                      })),
                    },
                  ],
                }
              : {}),
          },
        },
      );
      return {
        ...result,
        ok: true,
        externalId: data.messages?.[0]?.id ?? null,
        error: null,
      };
    } catch (error) {
      return {
        ...result,
        error:
          error instanceof Error
            ? error.message
            : "Não foi possível enviar por WhatsApp.",
      };
    }
  }
}

export function parseWhatsappTemplate(
  value: string | null,
): WhatsappMessageTemplate | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as WhatsappMessageTemplate;
  } catch {
    return null;
  }
}

/** Confirma o número e a conta, sem enviar nada. */
export async function checkWhatsappConnection(connection: WhatsappConnection) {
  const phone = await graphRequest<{
    display_phone_number?: string;
    verified_name?: string;
  }>(
    connection,
    `${connection.phoneNumberId}?fields=display_phone_number,verified_name`,
  );
  await graphRequest(
    connection,
    `${connection.businessAccountId}/message_templates?fields=name&limit=1`,
  );
  return [phone.verified_name, phone.display_phone_number]
    .filter(Boolean)
    .join(" · ");
}

const TEMPLATE_STATUS: Record<string, string> = {
  APPROVED: "Aprovado",
  PENDING: "Em análise",
  REJECTED: "Recusado",
  PAUSED: "Em pausa",
  DISABLED: "Desativado",
};

export type WhatsappTemplateStatus = {
  label: string;
  status: string;
  approved: boolean;
};

/** Pede aprovação dos textos que a Meta ainda não tem e devolve o estado de todos. */
export async function syncWhatsappTemplates(
  connection: WhatsappConnection,
  templates: Array<{ event_key: string; body: string }>,
): Promise<WhatsappTemplateStatus[]> {
  const remote = new Map<string, string>();
  let after: string | undefined;
  do {
    const page: {
      data?: Array<{ name: string; status: string; language: string }>;
      paging?: { cursors?: { after?: string }; next?: string };
    } = await graphRequest(
      connection,
      `${connection.businessAccountId}/message_templates?fields=name,status,language&limit=100${
        after ? `&after=${encodeURIComponent(after)}` : ""
      }`,
    );
    for (const item of page.data ?? []) {
      if (item.language === WHATSAPP_LANGUAGE) {
        remote.set(item.name, item.status);
      }
    }
    after = page.paging?.next ? page.paging.cursors?.after : undefined;
  } while (after);

  const result: WhatsappTemplateStatus[] = [];
  for (const template of templates) {
    const request = whatsappTemplateRequest(template.event_key, template.body);
    let status = remote.get(request.name);
    let failure: string | null = null;
    if (!status) {
      try {
        const created = await graphRequest<{ status?: string }>(
          connection,
          `${connection.businessAccountId}/message_templates`,
          request,
        );
        status = created.status ?? "PENDING";
      } catch (error) {
        failure =
          error instanceof Error ? error.message : "Erro ao pedir aprovação.";
      }
    }
    result.push({
      label: communicationEventLabel(template.event_key),
      status:
        failure ?? TEMPLATE_STATUS[status ?? ""] ?? status ?? "Desconhecido",
      approved: status === "APPROVED",
    });
  }
  return result;
}
