import { writeFileSync } from "node:fs";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { trimLogo } from "@/lib/logo-image";
import { calculateQuoteLine, calculateQuoteTotals } from "@/lib/quotes";
import { buildQuotePdf, vatByRate } from "@/modules/quotes/pdf";
import type { QuoteLineRecord, QuoteRecord } from "@/modules/quotes/repo";

function sample(count: number, filled: boolean) {
  const totals = Array.from({ length: count }, (_, index) =>
    calculateQuoteLine({
      serviceId: null,
      description:
        index === 1
          ? "Substituição do kit de distribuição com bomba de água e correia auxiliar"
          : `Serviço ${index + 1}`,
      quantity: index === 2 ? 1.5 : 1,
      estimatedMinutes: 60,
      laborCents: 4500,
      partsDescription:
        index === 1 ? "Kit de distribuição, bomba de água" : null,
      partsCents: index === 1 ? 128990 : 0,
      discountCents: index === 1 ? 2500 : 0,
      vatRate: index === 2 ? 6 : 23,
    }),
  );
  const sum = calculateQuoteTotals(totals);
  const lines: QuoteLineRecord[] = totals.map((line, index) => ({
    id: String(index),
    quote_id: "q",
    service_id: null,
    description: line.description,
    quantity: line.quantity,
    estimated_minutes: line.estimatedMinutes,
    labor_cents: line.laborCents,
    parts_description: line.partsDescription,
    parts_cents: line.partsCents,
    discount_cents: line.discountCents,
    vat_rate: line.vatRate,
    net_cents: line.netCents,
    vat_cents: line.vatCents,
    total_cents: line.totalCents,
    sort_order: index,
  }));
  const quote: QuoteRecord = {
    id: "q",
    number: "ORC-00052",
    customer_id: "c",
    vehicle_id: "v",
    appointment_id: null,
    quote_date: "2026-12-31",
    valid_until: "2027-01-15",
    status: "enviado",
    notes: filled ? "Prazo sujeito à disponibilidade das peças." : null,
    labor_cents: sum.laborCents,
    parts_cents: sum.partsCents,
    discount_cents: sum.discountCents,
    net_cents: sum.netCents,
    vat_cents: sum.vatCents,
    total_cents: sum.totalCents,
    created_at: new Date(),
    updated_at: new Date(),
  };
  return {
    workshop: {
      name: "Oficina Exemplo",
      nif: filled ? "500000000" : null,
      address: filled ? "Rua da Oficina, 12" : null,
      postalCode: filled ? "2785-000" : null,
      city: filled ? "Trajouce" : null,
      phone: filled ? "210 000 000" : null,
      email: filled ? "geral@example.com" : null,
    },
    quote,
    customerName: "Ștefan Conceição",
    customerNif: filled ? "123456789" : null,
    plate: "AA-00-AA",
    vehicleLabel: "Renault Clio",
    lines,
  };
}

async function build(name: string, count: number, filled: boolean) {
  const pdf = await buildQuotePdf(sample(count, filled));
  if (process.env.PDF_OUT) {
    writeFileSync(`${process.env.PDF_OUT}/${name}.pdf`, pdf);
  }
  const text = pdf.toString("latin1");
  expect(text.startsWith("%PDF")).toBe(true);
  return text.match(/\/Type \/Page\b(?!s)/g)?.length;
}

describe("PDF do orçamento", () => {
  it("cabe numa página num orçamento normal", async () => {
    expect(await build("normal", 3, true)).toBe(1);
  });

  it("aceita uma oficina sem contactos nem morada", async () => {
    expect(await build("vazio", 1, false)).toBe(1);
  });

  it("continua noutra página quando há muitas linhas", async () => {
    expect(await build("longo", 14, true)).toBe(2);
  });

  it("coloca o logotipo da oficina no cabeçalho", async () => {
    const mark = await sharp({
      create: { width: 120, height: 40, channels: 3, background: "#c00" },
    })
      .png()
      .toBuffer();
    const logo = await trimLogo(mark);
    const pdf = await buildQuotePdf({ ...sample(1, true), logo });
    expect(pdf.toString("latin1")).toContain("/Subtype /Image");
    const { extractText } = await import("unpdf");
    const { text } = await extractText(new Uint8Array(pdf), { mergePages: true });
    expect(text.replace(/\s/g, "")).not.toContain("OFICINAEXEMPLO");
  });

  it("separa o IVA por taxa", () => {
    expect(
      vatByRate([
        { vat_rate: "23.00", vat_cents: 100 },
        { vat_rate: 6, vat_cents: 10 },
        { vat_rate: 23, vat_cents: 50 },
      ]),
    ).toEqual([
      { rate: 23, cents: 150 },
      { rate: 6, cents: 10 },
    ]);
  });
});
