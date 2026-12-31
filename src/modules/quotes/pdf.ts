import PDFDocument from "pdfkit";
import { formatEuros } from "@/lib/money";
import { quoteStatusLabel } from "@/lib/quotes";
import { formatIsoDatePt } from "@/lib/workshop-time";
import type { QuoteLineRecord, QuoteRecord } from "@/modules/quotes/repo";

export async function buildQuotePdf(input: {
  workshopName: string;
  quote: QuoteRecord;
  customerName: string;
  plate: string;
  vehicleLabel: string;
  lines: QuoteLineRecord[];
}) {
  const doc = new PDFDocument({ margin: 48, size: "A4" });
  const chunks: Buffer[] = [];

  doc.on("data", (chunk) => {
    chunks.push(chunk as Buffer);
  });

  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  doc.fontSize(18).text("Garavio Manager");
  doc.fontSize(12).text(input.workshopName);
  doc.moveDown();
  doc.fontSize(16).text(`Orçamento ${input.quote.number}`);
  doc.fontSize(11).text(`Estado: ${quoteStatusLabel(input.quote.status)}`);
  doc.text(`Data: ${formatIsoDatePt(String(input.quote.quote_date))}`);
  doc.text(`Validade: ${formatIsoDatePt(String(input.quote.valid_until))}`);
  doc.moveDown();
  doc.text(`Cliente: ${input.customerName}`);
  doc.text(`Veículo: ${input.plate}${input.vehicleLabel ? ` · ${input.vehicleLabel}` : ""}`);
  doc.moveDown();

  for (const line of input.lines) {
    doc.fontSize(11).text(line.description);
    doc.fontSize(10).text(
      `Qtd ${Number(line.quantity)} · ${line.estimated_minutes} min · Mão de obra ${formatEuros(line.labor_cents)} · Peças ${formatEuros(line.parts_cents)} · IVA ${Number(line.vat_rate)}% · Total ${formatEuros(line.total_cents)}`,
    );
    if (line.parts_description) {
      doc.text(`Peças: ${line.parts_description}`);
    }
    doc.moveDown(0.4);
  }

  doc.moveDown();
  doc.fontSize(11).text(`Líquido: ${formatEuros(input.quote.net_cents)}`);
  doc.text(`IVA: ${formatEuros(input.quote.vat_cents)}`);
  doc.fontSize(13).text(`Total: ${formatEuros(input.quote.total_cents)}`);
  if (input.quote.notes) {
    doc.moveDown();
    doc.fontSize(10).text(`Observações: ${input.quote.notes}`);
  }
  doc.moveDown();
  doc.fontSize(9).text(
    "Documento interno da oficina. Não constitui fatura nem documento fiscal.",
  );
  doc.end();

  return done;
}
