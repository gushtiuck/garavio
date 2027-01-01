import { formatEuros } from "@/lib/money";
import {
  buildWorkshopDocumentPdf,
  longDocumentDate,
  vatByRate,
  type DocumentPdfWorkshop,
} from "@/lib/document-pdf";
import { quoteStatusLabel } from "@/lib/quotes";
import { formatIsoDatePt } from "@/lib/workshop-time";
import type { QuoteLineRecord, QuoteRecord } from "@/modules/quotes/repo";

export type QuotePdfWorkshop = DocumentPdfWorkshop;

export { vatByRate };

function lineDetails(line: QuoteLineRecord) {
  const details = [];
  if (line.estimated_minutes > 0) {
    details.push(`${line.estimated_minutes} min`);
  }
  if (line.parts_cents > 0 || line.parts_description) {
    details.push(`Mão de obra ${formatEuros(line.labor_cents)}`);
    details.push(
      `Peças ${formatEuros(line.parts_cents)}${
        line.parts_description ? ` (${line.parts_description})` : ""
      }`,
    );
  }
  if (line.discount_cents > 0) {
    details.push(`Desconto ${formatEuros(line.discount_cents)}`);
  }
  return details.join(" · ");
}

export async function buildQuotePdf(input: {
  workshop: QuotePdfWorkshop;
  logo?: Buffer | null;
  quote: QuoteRecord;
  customerName: string;
  customerNif: string | null;
  plate: string;
  vehicleLabel: string;
  lines: QuoteLineRecord[];
}) {
  const { quote } = input;
  const vehicle = [input.plate, input.vehicleLabel].filter(Boolean).join(" · ");
  return buildWorkshopDocumentPdf({
    workshop: input.workshop,
    logo: input.logo,
    title: "Orçamento",
    infoTitle: `Orçamento ${quote.number}`,
    statusLabel: quoteStatusLabel(quote.status),
    dateText: longDocumentDate(String(quote.quote_date).slice(0, 10)),
    subtitle: `Válido até ${formatIsoDatePt(String(quote.valid_until).slice(0, 10))}`,
    customerName: input.customerName,
    customerLines: [
      input.customerNif ? `NIF ${input.customerNif}` : "",
      vehicle,
    ],
    documentNumber: quote.number,
    lines: input.lines.map((line) => ({
      description: line.description,
      details: lineDetails(line),
      priceCents: line.labor_cents + line.parts_cents,
      quantity: line.quantity,
      netCents: line.net_cents,
    })),
    netCents: quote.net_cents,
    vatLines: vatByRate(input.lines),
    totalCents: quote.total_cents,
    notes: quote.notes,
  });
}
