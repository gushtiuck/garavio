import type { BillingPayload } from "@/lib/billing";
import { GenericBillingProvider } from "@/modules/billing/generic";
import { MoloniBillingProvider } from "@/modules/billing/moloni";
import {
  billingUnavailableMessage,
  resolveBillingConnection,
} from "@/modules/integrations/settings";

export type BillingCustomerInput = {
  name: string;
  nif: string;
  email: string | null;
};

export type BillingProviderResult = {
  ok: boolean;
  unavailable: boolean;
  provider: string;
  externalId: string | null;
  invoiceNumber: string | null;
  pdfBytes: Buffer | null;
  providerConfirmed: boolean;
  response: unknown;
  error: string | null;
};

export interface BillingProvider {
  id: string;
  isAvailable(): boolean;
  unavailableMessage(): string;
  createCustomer(input: BillingCustomerInput): Promise<BillingProviderResult>;
  getCustomer(externalId: string): Promise<BillingProviderResult>;
  createInvoice(payload: BillingPayload, idempotencyKey: string): Promise<BillingProviderResult>;
  getInvoiceStatus(externalId: string): Promise<BillingProviderResult>;
  getInvoiceDocument(externalId: string): Promise<BillingProviderResult>;
}

const UNAVAILABLE =
  "A faturação externa não está disponível: configure a ligação de saída ao software de faturação em Integrações.";

function unavailableResult(provider: string, message = UNAVAILABLE): BillingProviderResult {
  return {
    ok: false,
    unavailable: true,
    provider,
    externalId: null,
    invoiceNumber: null,
    pdfBytes: null,
    providerConfirmed: false,
    response: null,
    error: message,
  };
}

export class UnavailableBillingProvider implements BillingProvider {
  id = "nenhum";

  constructor(private readonly message = UNAVAILABLE) {}

  isAvailable() {
    return false;
  }

  unavailableMessage() {
    return this.message;
  }

  createCustomer(_input: BillingCustomerInput): Promise<BillingProviderResult> {
    return Promise.resolve(unavailableResult(this.id, this.message));
  }

  getCustomer(_externalId: string): Promise<BillingProviderResult> {
    return Promise.resolve(unavailableResult(this.id, this.message));
  }

  createInvoice(
    _payload: BillingPayload,
    _idempotencyKey: string,
  ): Promise<BillingProviderResult> {
    return Promise.resolve(unavailableResult(this.id, this.message));
  }

  getInvoiceStatus(_externalId: string): Promise<BillingProviderResult> {
    return Promise.resolve(unavailableResult(this.id, this.message));
  }

  getInvoiceDocument(_externalId: string): Promise<BillingProviderResult> {
    return Promise.resolve(unavailableResult(this.id, this.message));
  }
}

/** Liga-se ao software externo da oficina. Sem credenciais, o envio fica indisponível. */
export async function getBillingProvider(
  workshopId?: string | null,
): Promise<BillingProvider> {
  if (!workshopId) {
    return new UnavailableBillingProvider();
  }
  const connection = await resolveBillingConnection(workshopId);
  if (connection.provider === "moloni") {
    const provider = new MoloniBillingProvider(connection);
    return provider.isAvailable()
      ? provider
      : new UnavailableBillingProvider(provider.unavailableMessage());
  }
  if (connection.provider === "generico") {
    const provider = new GenericBillingProvider(connection);
    return provider.isAvailable()
      ? provider
      : new UnavailableBillingProvider(provider.unavailableMessage());
  }
  return new UnavailableBillingProvider(billingUnavailableMessage(connection));
}
