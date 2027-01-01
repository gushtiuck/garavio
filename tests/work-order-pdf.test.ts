import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { calculateQuoteLine, calculateQuoteTotals } from "@/lib/quotes";
import { buildWorkOrderPdf } from "@/modules/work-orders/pdf";
import type {
  WorkOrderPartRecord,
  WorkOrderRecord,
  WorkOrderServiceRecord,
  WorkSessionRecord,
} from "@/modules/work-orders/repo";

function sample(count: number, filled: boolean, extras = filled) {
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
  const extraPart: WorkOrderPartRecord | null = extras
    ? {
        id: "p1",
        work_order_id: "w",
        description: "Filtro de óleo",
        quantity: 1,
        unit_cents: 1200,
        vat_rate: 23,
        net_cents: 1200,
        vat_cents: 276,
        total_cents: 1476,
      }
    : null;
  const services: WorkOrderServiceRecord[] = totals.map((line, index) => ({
    id: String(index),
    work_order_id: "w",
    service_id: null,
    description: line.description,
    quantity: line.quantity,
    estimated_minutes: line.estimatedMinutes,
    approved_minutes: line.estimatedMinutes,
    actual_minutes: filled ? 45 : 0,
    actual_seconds: filled ? 2700 : 0,
    estimate_excluded: false,
    labor_cents: line.laborCents,
    final_labor_cents: line.laborCents,
    parts_description: line.partsDescription,
    parts_cents: line.partsCents,
    final_parts_cents: line.partsCents,
    discount_cents: line.discountCents,
    vat_rate: line.vatRate,
    net_cents: line.netCents,
    vat_cents: line.vatCents,
    total_cents: line.totalCents,
    mechanic_id: filled ? "m1" : null,
    status: filled ? "concluido" : "pendente",
    sort_order: index,
  }));
  const sum = calculateQuoteTotals(totals);
  const parts = extraPart ? [extraPart] : [];
  const workOrder: WorkOrderRecord = {
    id: "w",
    number: "FO-00012",
    quote_id: null,
    appointment_id: null,
    customer_id: "c",
    vehicle_id: "v",
    mechanic_id: filled ? "m1" : null,
    status: filled ? "concluida" : "aberta",
    notes: filled ? "Cliente pediu revisão dos travões." : null,
    damage_notes: filled ? "Risco no para-choques." : null,
    plate_confirmed: true,
    mileage_in: filled ? 84210 : null,
    received_at: filled ? "2026-12-31T09:00:00.000Z" : null,
    promised_at: filled ? "2027-01-02T17:00:00.000Z" : null,
    completed_at: filled ? "2026-12-31T18:00:00.000Z" : null,
    delivered_at: null,
    billing_validated_at: null,
    billing_validated_by: null,
    labor_cents: sum.laborCents,
    parts_cents: sum.partsCents + (extraPart?.net_cents ?? 0),
    discount_cents: sum.discountCents,
    net_cents: sum.netCents + (extraPart?.net_cents ?? 0),
    vat_cents: sum.vatCents + (extraPart?.vat_cents ?? 0),
    total_cents: sum.totalCents + (extraPart?.total_cents ?? 0),
    created_at: new Date("2026-12-31T08:00:00.000Z"),
    updated_at: new Date("2026-12-31T08:00:00.000Z"),
  };
  const sessions: WorkSessionRecord[] = filled
    ? [
        {
          id: "s1",
          work_order_service_id: "0",
          mechanic_id: "m1",
          started_at: "2026-12-31T10:00:00.000Z",
          ended_at: "2026-12-31T10:45:00.000Z",
          duration_seconds: 2700,
          status: "concluida",
          mechanic_name: "João Mecânico",
        },
      ]
    : [];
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
    workOrder,
    customerName: "Ștefan Conceição",
    customerNif: filled ? "123456789" : null,
    plate: "AA-00-AA",
    vehicleLabel: "Renault Clio",
    mechanicName: filled ? "João Mecânico" : null,
    timezone: "Europe/Lisbon",
    services,
    parts,
    sessions,
    damages: extras ? [{ description: "Farolim partido" }] : [],
  };
}

async function build(
  name: string,
  count: number,
  filled: boolean,
  extras = filled,
) {
  const pdf = await buildWorkOrderPdf(sample(count, filled, extras));
  if (process.env.PDF_OUT) {
    writeFileSync(`${process.env.PDF_OUT}/${name}.pdf`, pdf);
  }
  const text = pdf.toString("latin1");
  expect(text.startsWith("%PDF")).toBe(true);
  return { pdf, pages: text.match(/\/Type \/Page\b(?!s)/g)?.length };
}

describe("PDF da folha de obra", () => {
  it("cabe numa página numa folha normal", async () => {
    expect((await build("folha-normal", 1, true, false)).pages).toBe(1);
  });

  it("aceita uma oficina sem contactos nem morada", async () => {
    expect((await build("folha-vazia", 1, false)).pages).toBe(1);
  });

  it("continua noutra página quando há muitas linhas", async () => {
    expect((await build("folha-longa", 14, true)).pages).toBeGreaterThan(1);
  });

  it("usa o título e o número da folha", async () => {
    const { pdf } = await build("folha-texto", 1, true, true);
    const { extractText } = await import("unpdf");
    const extracted = await extractText(new Uint8Array(pdf), { mergePages: true });
    const text = Array.isArray(extracted.text)
      ? extracted.text.join("\n")
      : String(extracted.text);
    const compact = text.replace(/\s+/g, " ");
    expect(compact).toContain("Folha de obra");
    expect(compact).toContain("FO-00012");
    expect(compact.replace(/ /g, "")).toContain("OFICINAEXEMPLO");
    expect(compact).toContain("Ștefan Conceição");
    expect(compact).toContain("Total sem IVA");
  });
});
