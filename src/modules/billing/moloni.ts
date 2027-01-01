import type { BillingPayload } from "@/lib/billing";
import { todayInTimeZone } from "@/lib/workshop-time";
import type { BillingConnection } from "@/modules/integrations/settings";
import type {
  BillingCustomerInput,
  BillingProvider,
  BillingProviderResult,
} from "@/modules/billing/providers";

const TIMEOUT_MS = 20_000;
const MAX_PDF_BYTES = 10 * 1024 * 1024;

function moloniBase() {
  return (
    process.env.MOLONI_API_URL?.trim() || "https://api.moloni.pt/v1"
  ).replace(/\/$/, "");
}

function result(
  partial: Partial<BillingProviderResult> &
    Pick<BillingProviderResult, "ok" | "unavailable" | "error">,
): BillingProviderResult {
  return {
    provider: "moloni",
    externalId: null,
    invoiceNumber: null,
    pdfBytes: null,
    providerConfirmed: false,
    response: null,
    ...partial,
  };
}

function todayIso() {
  return todayInTimeZone("Europe/Lisbon");
}

function euros(cents: number) {
  return Math.round(cents) / 100;
}

function moloniError(body: unknown, status: number) {
  if (body && typeof body === "object") {
    const record = body as Record<string, unknown>;
    if (typeof record.error_description === "string") {
      return record.error_description;
    }
    if (typeof record.error === "string") {
      return record.error;
    }
    const first = Object.values(record)[0];
    if (typeof first === "string") {
      return first;
    }
  }
  return `O Moloni recusou o pedido (${status}).`;
}

async function moloniGrant(connection: BillingConnection) {
  if (
    !connection.clientId.trim() ||
    !connection.clientSecret ||
    !connection.username.trim() ||
    !connection.password
  ) {
    throw new Error("Faltam as credenciais do Moloni.");
  }
  const url = new URL(`${moloniBase()}/grant/`);
  url.searchParams.set("grant_type", "password");
  url.searchParams.set("client_id", connection.clientId.trim());
  url.searchParams.set("client_secret", connection.clientSecret);
  url.searchParams.set("username", connection.username.trim());
  url.searchParams.set("password", connection.password);
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = (await response.json().catch(() => ({}))) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!response.ok || !body.access_token) {
    throw new Error(
      body.error_description ||
        body.error ||
        "O Moloni recusou as credenciais.",
    );
  }
  return body.access_token;
}

async function moloniPost<T>(
  token: string,
  path: string,
  payload: Record<string, unknown>,
): Promise<T> {
  const url = `${moloniBase()}/${path}/?access_token=${encodeURIComponent(token)}&json=true`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const body = (await response.json().catch(() => null)) as T;
  if (!response.ok) {
    throw new Error(moloniError(body, response.status));
  }
  if (body && typeof body === "object" && "error" in (body as object)) {
    throw new Error(moloniError(body, response.status));
  }
  return body;
}

async function findCustomerId(
  token: string,
  connection: BillingConnection,
  nif: string,
) {
  const rows = await moloniPost<Array<{ customer_id?: number }>>(
    token,
    "customers/getByVat",
    {
      company_id: Number(connection.companyId),
      vat: nif,
    },
  );
  const id = Array.isArray(rows) ? rows[0]?.customer_id : undefined;
  return id ? String(id) : null;
}

async function ensureCustomer(
  token: string,
  connection: BillingConnection,
  customer: BillingPayload["customer"],
) {
  const existing = await findCustomerId(token, connection, customer.nif);
  if (existing) {
    return existing;
  }
  if (
    !connection.languageId.trim() ||
    !connection.maturityDateId.trim() ||
    !connection.paymentMethodId.trim()
  ) {
    throw new Error(
      "O cliente não existe no Moloni. Crie-o lá ou preencha o idioma, o prazo de vencimento e o método de pagamento em Integrações para o Garavio o criar.",
    );
  }
  const created = await moloniPost<{ customer_id?: number; valid?: number }>(
    token,
    "customers/insert",
    {
      company_id: Number(connection.companyId),
      vat: customer.nif,
      number: customer.nif.slice(0, 20),
      name: customer.name,
      language_id: Number(connection.languageId),
      address: customer.address?.trim() || "Morada não indicada",
      zip_code: customer.postalCode ?? "",
      city: customer.city?.trim() || "Não indicada",
      country_id: Number(connection.countryId || "1"),
      email: customer.email ?? "",
      maturity_date_id: Number(connection.maturityDateId),
      payment_method_id: Number(connection.paymentMethodId),
    },
  );
  if (!created.customer_id) {
    throw new Error("O Moloni não devolveu o identificador do cliente.");
  }
  return String(created.customer_id);
}

function lineProduct(
  connection: BillingConnection,
  line: BillingPayload["services"][number],
  productId: string,
  order: number,
) {
  const taxes = connection.taxId.trim()
    ? [{ tax_id: Number(connection.taxId), order: 0 }]
    : [];
  return {
    product_id: Number(productId),
    name: line.description,
    qty: line.quantity,
    price: euros(line.unitCents),
    discount:
      line.unitCents > 0
        ? Math.min(100, (line.discountCents / (line.unitCents * line.quantity || 1)) * 100)
        : 0,
    order,
    ...(taxes.length > 0
      ? { taxes }
      : { exemption_reason: "M00" }),
  };
}

async function downloadPdf(url: string) {
  const absolute = url.startsWith("http")
    ? url
    : new URL(url, `${moloniBase()}/`).toString();
  const response = await fetch(absolute, {
    cache: "no-store",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error("O Moloni não disponibilizou o PDF da fatura.");
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_PDF_BYTES) {
    throw new Error("O PDF devolvido pelo Moloni é inválido.");
  }
  return bytes;
}

export async function testMoloniConnection(connection: BillingConnection) {
  const token = await moloniGrant(connection);
  const companies = await moloniPost<Array<{ company_id?: number; name?: string }>>(
    token,
    "companies/getAll",
    {},
  );
  if (!Array.isArray(companies) || companies.length === 0) {
    throw new Error("O Moloni não devolveu empresas para estas credenciais.");
  }
  if (connection.companyId.trim()) {
    const match = companies.find(
      (item) => String(item.company_id) === connection.companyId.trim(),
    );
    if (!match) {
      throw new Error(
        "As credenciais são válidas, mas o ID da empresa não corresponde a nenhuma empresa desta conta.",
      );
    }
    return `Ligação ao Moloni validada: ${match.name ?? connection.companyId}.`;
  }
  return `Ligação ao Moloni validada. Empresas: ${companies
    .map((item) => `${item.name ?? "Empresa"} (${item.company_id})`)
    .join(", ")}.`;
}

export class MoloniBillingProvider implements BillingProvider {
  id = "moloni";

  constructor(private readonly connection: BillingConnection) {}

  isAvailable() {
    return Boolean(
      this.connection.clientId.trim() &&
        this.connection.clientSecret &&
        this.connection.username.trim() &&
        this.connection.password &&
        this.connection.companyId.trim() &&
        this.connection.documentSetId.trim() &&
        this.connection.productId.trim(),
    );
  }

  unavailableMessage() {
    return "A faturação no Moloni não está disponível: faltam credenciais, empresa, série ou artigo.";
  }

  async createCustomer(input: BillingCustomerInput) {
    if (!this.isAvailable()) {
      return result({
        ok: false,
        unavailable: true,
        error: this.unavailableMessage(),
      });
    }
    try {
      const token = await moloniGrant(this.connection);
      const existing = await findCustomerId(token, this.connection, input.nif);
      return result({
        ok: Boolean(existing),
        unavailable: false,
        externalId: existing,
        providerConfirmed: Boolean(existing),
        error: existing
          ? null
          : "O cliente ainda não existe no Moloni.",
        response: { customer_id: existing },
      });
    } catch (error) {
      return result({
        ok: false,
        unavailable: false,
        error:
          error instanceof Error
            ? error.message
            : "Não foi possível consultar o cliente no Moloni.",
      });
    }
  }

  getCustomer(externalId: string) {
    return Promise.resolve(
      result({
        ok: false,
        unavailable: false,
        error: `A consulta do cliente ${externalId} faz-se no Moloni.`,
      }),
    );
  }

  async createInvoice(
    payload: BillingPayload,
    _idempotencyKey: string,
  ): Promise<BillingProviderResult> {
    if (!this.isAvailable()) {
      return result({
        ok: false,
        unavailable: true,
        error: this.unavailableMessage(),
      });
    }
    try {
      const token = await moloniGrant(this.connection);
      const customerId = await ensureCustomer(
        token,
        this.connection,
        payload.customer,
      );
      const products = [
        ...payload.services.map((line, index) =>
          lineProduct(this.connection, line, this.connection.productId, index),
        ),
        ...payload.parts.map((line, index) =>
          lineProduct(
            this.connection,
            line,
            this.connection.partsProductId.trim() || this.connection.productId,
            payload.services.length + index,
          ),
        ),
      ];
      if (products.length === 0) {
        return result({
          ok: false,
          unavailable: false,
          error: "A folha não tem serviços nem peças para faturar.",
        });
      }
      const date = todayIso();
      const inserted = await moloniPost<{
        valid?: number;
        document_id?: number;
      }>(token, "invoices/insert", {
        company_id: Number(this.connection.companyId),
        date,
        expiration_date: date,
        document_set_id: Number(this.connection.documentSetId),
        customer_id: Number(customerId),
        our_reference: payload.workOrderNumber,
        notes: `Folha ${payload.workOrderNumber} · ${payload.vehicle.plate}`,
        products,
        status: this.connection.closeDocument ? 1 : 0,
      });
      if (!inserted.document_id) {
        return result({
          ok: false,
          unavailable: false,
          error: "O Moloni não devolveu o identificador da fatura.",
          response: inserted,
        });
      }
      const documentId = String(inserted.document_id);
      const invoice = await moloniPost<{
        document_id?: number;
        number?: number;
        document_set?: { name?: string };
        status?: number;
      }>(token, "invoices/getOne", {
        company_id: Number(this.connection.companyId),
        document_id: inserted.document_id,
      });
      const invoiceNumber = invoice.number
        ? [invoice.document_set?.name, invoice.number].filter(Boolean).join(" ")
        : documentId;

      let pdfBytes: Buffer | null = null;
      let pdfError: string | null = null;
      if (this.connection.closeDocument) {
        try {
          const link = await moloniPost<{ url?: string }>(
            token,
            "documents/getPDFLink",
            {
              company_id: Number(this.connection.companyId),
              document_id: inserted.document_id,
              signed: 1,
            },
          );
          if (!link.url) {
            pdfError = "O Moloni criou a fatura, mas não devolveu a ligação do PDF.";
          } else {
            pdfBytes = await downloadPdf(link.url);
          }
        } catch (error) {
          pdfError =
            error instanceof Error
              ? error.message
              : "O Moloni criou a fatura, mas o PDF não pôde ser obtido.";
        }
      } else {
        pdfError =
          "A fatura ficou em rascunho no Moloni. O PDF só fica disponível depois de o documento ser fechado.";
      }

      return result({
        ok: true,
        unavailable: false,
        externalId: documentId,
        invoiceNumber,
        pdfBytes,
        providerConfirmed: true,
        response: {
          document_id: inserted.document_id,
          number: invoice.number ?? null,
          status: invoice.status ?? null,
        },
        error: pdfError,
      });
    } catch (error) {
      return result({
        ok: false,
        unavailable: false,
        error:
          error instanceof Error
            ? error.message
            : "Não foi possível enviar a fatura ao Moloni.",
      });
    }
  }

  async getInvoiceStatus(externalId: string) {
    return this.getInvoiceDocument(externalId);
  }

  async getInvoiceDocument(externalId: string): Promise<BillingProviderResult> {
    if (!this.isAvailable()) {
      return result({
        ok: false,
        unavailable: true,
        error: this.unavailableMessage(),
      });
    }
    try {
      const token = await moloniGrant(this.connection);
      const invoice = await moloniPost<{
        document_id?: number;
        number?: number;
        status?: number;
      }>(token, "invoices/getOne", {
        company_id: Number(this.connection.companyId),
        document_id: Number(externalId),
      });
      if (!invoice.document_id) {
        return result({
          ok: false,
          unavailable: false,
          error: "O Moloni não encontrou esta fatura.",
          response: invoice,
        });
      }
      let pdfBytes: Buffer | null = null;
      if (invoice.status === 1) {
        const link = await moloniPost<{ url?: string }>(
          token,
          "documents/getPDFLink",
          {
            company_id: Number(this.connection.companyId),
            document_id: invoice.document_id,
            signed: 1,
          },
        );
        if (link.url) {
          pdfBytes = await downloadPdf(link.url);
        }
      }
      return result({
        ok: true,
        unavailable: false,
        externalId: String(invoice.document_id),
        invoiceNumber: invoice.number ? String(invoice.number) : String(invoice.document_id),
        pdfBytes,
        providerConfirmed: true,
        response: invoice,
        error: pdfBytes ? null : "O PDF ainda não está disponível.",
      });
    } catch (error) {
      return result({
        ok: false,
        unavailable: false,
        error:
          error instanceof Error
            ? error.message
            : "Não foi possível consultar a fatura no Moloni.",
      });
    }
  }
}
