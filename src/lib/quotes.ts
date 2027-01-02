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

export const QUOTE_LIST_VIEWS = [
  { value: "pendentes", label: "Pendentes" },
  { value: "marcacao", label: "Convertidos em marcação" },
  { value: "folha", label: "Convertidos em folha de obra" },
  { value: "todos", label: "Todos" },
] as const;

export type QuoteListView = (typeof QUOTE_LIST_VIEWS)[number]["value"];

/** A lista abre nos orçamentos que ainda não seguiram para marcação nem para folha. */
export function parseQuoteListView(value: string | undefined): QuoteListView {
  return QUOTE_LIST_VIEWS.some((item) => item.value === value)
    ? (value as QuoteListView)
    : "pendentes";
}

/** Pendente: ainda sem marcação nem folha, e o orçamento continua em aberto. */
export function isQuoteListPending(input: {
  status: string;
  validUntil: string;
  today: string;
  appointmentId: string | null;
  workOrderId: string | null;
}) {
  if (input.appointmentId || input.workOrderId) return false;
  const status = effectiveQuoteStatus(input.status, input.validUntil, input.today);
  return status !== "rejeitado" && status !== "expirado";
}

export const QUOTE_DECISIONS = [
  { value: "aprovados", label: "Aprovados" },
  { value: "rejeitados", label: "Rejeitados" },
] as const;

export type QuoteDecision = (typeof QUOTE_DECISIONS)[number]["value"];

export function parseQuoteDecision(value: string | undefined): QuoteDecision | undefined {
  return QUOTE_DECISIONS.some((item) => item.value === value)
    ? (value as QuoteDecision)
    : undefined;
}

export function quoteListEmpty(view: QuoteListView, decision?: QuoteDecision) {
  if (decision === "aprovados") return "Não há orçamentos aprovados nesta vista.";
  if (decision === "rejeitados") return "Não há orçamentos rejeitados nesta vista.";
  if (view === "marcacao") return "Não há orçamentos convertidos em marcação.";
  if (view === "folha") return "Não há orçamentos convertidos em folha de obra.";
  if (view === "todos") return "Ainda não há orçamentos.";
  return "Não há orçamentos pendentes.";
}

export function isQuoteEditable(status: string) {
  return status === "rascunho" || status === "enviado";
}

/** Puxar o orçamento para uma folha significa que o cliente o aprovou. */
export function canPullQuote(status: string) {
  return status === "rascunho" || status === "enviado" || status === "aprovado" || status === "expirado";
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
