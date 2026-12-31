export const QUOTE_STATUSES = [
  { value: "rascunho", label: "Rascunho" },
  { value: "enviado", label: "Enviado" },
  { value: "aprovado", label: "Aprovado" },
  { value: "rejeitado", label: "Rejeitado" },
  { value: "expirado", label: "Expirado" },
] as const;

export type QuoteStatus = (typeof QUOTE_STATUSES)[number]["value"];

export type QuoteLineInput = {
  serviceId: string | null;
  description: string;
  quantity: number;
  estimatedMinutes: number;
  laborCents: number;
  partsDescription: string | null;
  partsCents: number;
  discountCents: number;
  vatRate: number;
};

export type QuoteLineTotals = QuoteLineInput & {
  netCents: number;
  vatCents: number;
  totalCents: number;
};

export type QuoteTotals = {
  laborCents: number;
  partsCents: number;
  discountCents: number;
  netCents: number;
  vatCents: number;
  totalCents: number;
};

export function quoteStatusLabel(status: string) {
  return QUOTE_STATUSES.find((item) => item.value === status)?.label ?? status;
}

export function isQuoteStatus(value: string): value is QuoteStatus {
  return QUOTE_STATUSES.some((item) => item.value === value);
}

export function isQuoteEditable(status: string) {
  return status === "rascunho" || status === "enviado";
}

export function effectiveQuoteStatus(status: string, validUntil: string, today: string) {
  if (
    (status === "rascunho" || status === "enviado") &&
    validUntil < today
  ) {
    return "expirado";
  }
  return status;
}

export function calculateQuoteLine(input: QuoteLineInput): QuoteLineTotals {
  const quantity = input.quantity > 0 ? input.quantity : 0;
  const gross = Math.round((input.laborCents + input.partsCents) * quantity);
  const discountCents = Math.min(Math.max(input.discountCents, 0), gross);
  const netCents = gross - discountCents;
  const vatCents = Math.round(netCents * (input.vatRate / 100));
  return {
    ...input,
    quantity,
    discountCents,
    netCents,
    vatCents,
    totalCents: netCents + vatCents,
  };
}

export function calculateQuoteTotals(lines: QuoteLineTotals[]): QuoteTotals {
  return lines.reduce(
    (totals, line) => ({
      laborCents: totals.laborCents + Math.round(line.laborCents * line.quantity),
      partsCents: totals.partsCents + Math.round(line.partsCents * line.quantity),
      discountCents: totals.discountCents + line.discountCents,
      netCents: totals.netCents + line.netCents,
      vatCents: totals.vatCents + line.vatCents,
      totalCents: totals.totalCents + line.totalCents,
    }),
    {
      laborCents: 0,
      partsCents: 0,
      discountCents: 0,
      netCents: 0,
      vatCents: 0,
      totalCents: 0,
    },
  );
}

export function formatDocumentNumber(prefix: string, value: number) {
  return `${prefix}-${String(value).padStart(5, "0")}`;
}
