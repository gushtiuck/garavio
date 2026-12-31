import type { BillingPayload } from "@/lib/billing";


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
  "A faturação externa não está disponível: ainda não existe software de faturação contratado.";

function unavailableResult(provider: string): BillingProviderResult {
  return {
    ok: false,
    unavailable: true,
    provider,
    externalId: null,
    providerConfirmed: false,
    response: null,
    error: UNAVAILABLE,
  };
}

export class UnavailableBillingProvider implements BillingProvider {
  id = "nenhum";

  isAvailable() {
    return false;
  }

  unavailableMessage() {
    return UNAVAILABLE;
  }

  createCustomer(_input: BillingCustomerInput): Promise<BillingProviderResult> {
    return Promise.resolve(unavailableResult(this.id));
  }

  getCustomer(_externalId: string): Promise<BillingProviderResult> {
    return Promise.resolve(unavailableResult(this.id));
  }

  createInvoice(
    _payload: BillingPayload,
    _idempotencyKey: string,
  ): Promise<BillingProviderResult> {
    return Promise.resolve(unavailableResult(this.id));
  }

  getInvoiceStatus(_externalId: string): Promise<BillingProviderResult> {
    return Promise.resolve(unavailableResult(this.id));
  }

  getInvoiceDocument(_externalId: string): Promise<BillingProviderResult> {
    return Promise.resolve(unavailableResult(this.id));
  }
}

export function getBillingProvider(): BillingProvider {
  return new UnavailableBillingProvider();
}
