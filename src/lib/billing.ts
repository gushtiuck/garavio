export const BILLING_STATUSES = [
  { value: "pendente", label: "Pendente" },
  { value: "aguarda_confirmacao", label: "Aguarda confirmação" },
  { value: "emitida", label: "Emitida" },
  { value: "falhada", label: "Falhada" },
  { value: "indisponivel", label: "Indisponível" },
] as const;

export type BillingStatus = (typeof BILLING_STATUSES)[number]["value"];

export const API_SCOPES = [
  "customers.read",
  "vehicles.read",
  "work_orders.read",
  "billing.read",
  "billing.write",
] as const;

export type ApiScope = (typeof API_SCOPES)[number];

export type BillingLine = {
  description: string;
  quantity: number;
  unitCents: number;
  discountCents: number;
  vatRate: number;
  netCents: number;
  vatCents: number;
  totalCents: number;
};

export type BillingPayload = {
  workOrderId: string;
  workOrderNumber: string;
  customer: {
    id: string;
    name: string;
    nif: string;
    email: string | null;
    address: string | null;
    postalCode: string | null;
    city: string | null;
  };
  vehicle: {
    id: string;
    plate: string;
    vin: string | null;
  };
  services: BillingLine[];
  parts: BillingLine[];
  discountCents: number;
  netCents: number;
  vatCents: number;
  totalCents: number;
};

export function billingStatusLabel(status: string) {
  return BILLING_STATUSES.find((item) => item.value === status)?.label ?? status;
}

export function billingIdempotencyKey(workOrderId: string, provided?: string | null) {
  const custom = provided?.trim();
  if (custom) {
    return custom;
  }
  return `billing:work_order:${workOrderId}`;
}

export function canConfirmInvoiceIssued(input: {
  externalId: string | null | undefined;
  providerConfirmed: boolean;
}) {
  return Boolean(input.externalId?.trim()) && input.providerConfirmed;
}

export function nextBillingStatus(input: {
  unavailable: boolean;
  ok: boolean;
  externalId: string | null;
  providerConfirmed: boolean;
}): BillingStatus {
  if (input.unavailable) {
    return "indisponivel";
  }
  if (!input.ok) {
    return "falhada";
  }
  if (canConfirmInvoiceIssued(input)) {
    return "emitida";
  }
  return "aguarda_confirmacao";
}

export function hasApiScope(scopes: readonly string[], scope: ApiScope) {
  return scopes.includes(scope);
}
