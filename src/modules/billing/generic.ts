import type { BillingPayload } from "@/lib/billing";
import type { BillingConnection } from "@/modules/integrations/settings";
import type {
  BillingCustomerInput,
  BillingProvider,
  BillingProviderResult,
} from "@/modules/billing/providers";

const TIMEOUT_MS = 20_000;
const MAX_PDF_BYTES = 10 * 1024 * 1024;

function result(
  partial: Partial<BillingProviderResult> &
    Pick<BillingProviderResult, "ok" | "unavailable" | "error">,
): BillingProviderResult {
  return {
    provider: "generico",
    externalId: null,
    invoiceNumber: null,
    pdfBytes: null,
    providerConfirmed: false,
    response: null,
    ...partial,
  };
}

function asRecord(value: unknown) {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : null;
}

function firstString(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }
  return null;
}

export function parseGenericInvoiceResponse(body: unknown) {
  const record = asRecord(body);
  if (!record) {
    return null;
  }
  const nested = asRecord(record.data) ?? record;
  const externalId = firstString(nested, [
    "id",
    "externalId",
    "external_id",
    "document_id",
    "invoiceId",
    "invoice_id",
  ]);
  if (!externalId) {
    return null;
  }
  return {
    externalId,
    invoiceNumber: firstString(nested, [
      "number",
      "invoiceNumber",
      "invoice_number",
      "document_number",
    ]),
    pdfUrl: firstString(nested, ["pdfUrl", "pdf_url", "url"]),
    pdfBase64: (() => {
      const value = firstString(nested, ["pdfBase64", "pdf_base64", "pdf"]);
      return value && !/^https?:\/\//i.test(value) ? value : null;
    })(),
  };
}

async function downloadPdf(url: string, apiKey: string) {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${apiKey}` },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`O software de faturação não devolveu o PDF (${response.status}).`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_PDF_BYTES) {
    throw new Error("O PDF devolvido pelo software de faturação é inválido.");
  }
  return bytes;
}

export class GenericBillingProvider implements BillingProvider {
  id = "generico";

  constructor(private readonly connection: BillingConnection) {}

  isAvailable() {
    return Boolean(this.connection.apiUrl.trim() && this.connection.apiKey);
  }

  unavailableMessage() {
    return "A faturação externa não está disponível: indique o URL e a chave da API do software de faturação.";
  }

  createCustomer(_input: BillingCustomerInput) {
    return Promise.resolve(
      result({
        ok: false,
        unavailable: false,
        error:
          "O cliente segue no pedido da fatura. Este software genérico não tem um endpoint próprio de clientes.",
      }),
    );
  }

  getCustomer(_externalId: string) {
    return Promise.resolve(
      result({
        ok: false,
        unavailable: false,
        error: "A consulta de clientes não está disponível neste software genérico.",
      }),
    );
  }

  async createInvoice(
    payload: BillingPayload,
    idempotencyKey: string,
  ): Promise<BillingProviderResult> {
    if (!this.isAvailable() || !this.connection.apiKey) {
      return result({
        ok: false,
        unavailable: true,
        error: this.unavailableMessage(),
      });
    }

    let response: Response;
    try {
      response = await fetch(this.connection.apiUrl, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.connection.apiKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({
          companyId: this.connection.companyId || null,
          idempotencyKey,
          invoice: payload,
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return result({
        ok: false,
        unavailable: false,
        error: "Não foi possível contactar o software de faturação.",
      });
    }

    const body = (await response.json().catch(() => null)) as unknown;
    if (!response.ok) {
      const record = asRecord(body);
      const message =
        (record && firstString(record, ["error", "message"])) ||
        `O software de faturação recusou o pedido (${response.status}).`;
      return result({
        ok: false,
        unavailable: false,
        error: message,
        response: body,
      });
    }

    const parsed = parseGenericInvoiceResponse(body);
    if (!parsed) {
      return result({
        ok: false,
        unavailable: false,
        error:
          "O software de faturação respondeu sem o identificador da fatura. O pedido não foi considerado emitido.",
        response: body,
      });
    }

    let pdfBytes: Buffer | null = null;
    try {
      if (parsed.pdfBase64) {
        pdfBytes = Buffer.from(parsed.pdfBase64, "base64");
      } else if (parsed.pdfUrl) {
        pdfBytes = await downloadPdf(parsed.pdfUrl, this.connection.apiKey);
      }
    } catch (error) {
      return result({
        ok: true,
        unavailable: false,
        externalId: parsed.externalId,
        invoiceNumber: parsed.invoiceNumber,
        providerConfirmed: true,
        response: body,
        error:
          error instanceof Error
            ? error.message
            : "A fatura foi criada, mas o PDF não pôde ser obtido.",
      });
    }

    return result({
      ok: true,
      unavailable: false,
      externalId: parsed.externalId,
      invoiceNumber: parsed.invoiceNumber,
      pdfBytes,
      providerConfirmed: true,
      response: body,
      error: pdfBytes
        ? null
        : "A fatura foi criada, mas o software não devolveu o PDF.",
    });
  }

  getInvoiceStatus(externalId: string) {
    return this.getInvoiceDocument(externalId);
  }

  async getInvoiceDocument(externalId: string): Promise<BillingProviderResult> {
    if (!this.isAvailable() || !this.connection.apiKey) {
      return result({
        ok: false,
        unavailable: true,
        error: this.unavailableMessage(),
      });
    }
    const url = new URL(this.connection.apiUrl);
    url.searchParams.set("id", externalId);
    try {
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${this.connection.apiKey}` },
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const body = (await response.json().catch(() => null)) as unknown;
      if (!response.ok) {
        return result({
          ok: false,
          unavailable: false,
          error: `Não foi possível consultar a fatura (${response.status}).`,
          response: body,
        });
      }
      const parsed = parseGenericInvoiceResponse(body);
      if (!parsed) {
        return result({
          ok: false,
          unavailable: false,
          error: "A consulta não devolveu o identificador da fatura.",
          response: body,
        });
      }
      return result({
        ok: true,
        unavailable: false,
        externalId: parsed.externalId,
        invoiceNumber: parsed.invoiceNumber,
        providerConfirmed: true,
        response: body,
        error: null,
      });
    } catch {
      return result({
        ok: false,
        unavailable: false,
        error: "Não foi possível consultar a fatura no software externo.",
      });
    }
  }
}

export async function testGenericBillingConnection(connection: BillingConnection) {
  if (!connection.apiUrl.trim() || !connection.apiKey) {
    throw new Error("Guarde primeiro o URL e a chave da API.");
  }
  const response = await fetch(connection.apiUrl, {
    method: "GET",
    headers: { Authorization: `Bearer ${connection.apiKey}` },
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.status === 401 || response.status === 403) {
    throw new Error("O software de faturação recusou as credenciais.");
  }
  if (!response.ok && response.status !== 404 && response.status !== 405) {
    throw new Error(
      `O software de faturação respondeu com o estado ${response.status}.`,
    );
  }
  return "Ligação ao software de faturação estabelecida.";
}
