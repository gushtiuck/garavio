import { describe, expect, it } from "vitest";
import {
  billingIdempotencyKey,
  canConfirmInvoiceIssued,
  nextBillingStatus,
} from "@/lib/billing";
import { UnavailableBillingProvider } from "@/modules/billing/providers";
import {
  signWebhookBody,
  verifyWebhookSignature,
} from "@/modules/integrations/webhook";

describe("faturação e integrações", () => {
  it("usa uma chave de idempotência estável por folha de obra", () => {
    expect(billingIdempotencyKey("folha-1")).toBe("billing:work_order:folha-1");
    expect(billingIdempotencyKey("folha-1", "pedido-externo")).toBe("pedido-externo");
  });

  it("só considera a fatura emitida com identificador e confirmação externa", () => {
    expect(
      canConfirmInvoiceIssued({ externalId: null, providerConfirmed: true }),
    ).toBe(false);
    expect(
      canConfirmInvoiceIssued({ externalId: "FT-1", providerConfirmed: false }),
    ).toBe(false);
    expect(
      canConfirmInvoiceIssued({ externalId: "FT-1", providerConfirmed: true }),
    ).toBe(true);
  });

  it("não marca como emitida uma resposta sem confirmação do fornecedor", () => {
    expect(
      nextBillingStatus({
        unavailable: false,
        ok: true,
        externalId: "FT-1",
        providerConfirmed: false,
      }),
    ).toBe("aguarda_confirmacao");
    expect(
      nextBillingStatus({
        unavailable: true,
        ok: false,
        externalId: null,
        providerConfirmed: false,
      }),
    ).toBe("indisponivel");
  });

  it("não inventa uma fatura quando não há fornecedor contratado", async () => {
    const provider = new UnavailableBillingProvider();
    const result = await provider.createInvoice(
      {
        workOrderId: "1",
        workOrderNumber: "FO-1",
        customer: {
          id: "c1",
          name: "Ana",
          nif: "500000000",
          email: null,
          address: null,
          postalCode: null,
          city: null,
        },
        vehicle: { id: "v1", plate: "AA-00-AA", vin: null },
        services: [],
        parts: [],
        discountCents: 0,
        netCents: 0,
        vatCents: 0,
        totalCents: 0,
      },
      "billing:work_order:1",
    );
    expect(provider.isAvailable()).toBe(false);
    expect(result.ok).toBe(false);
    expect(result.unavailable).toBe(true);
    expect(result.externalId).toBeNull();
    expect(result.invoiceNumber).toBeNull();
    expect(result.pdfBytes).toBeNull();
    expect(result.providerConfirmed).toBe(false);
  });

  it("valida a assinatura HMAC do webhook", () => {
    const body = '{"event_id":"evt-1"}';
    const signature = signWebhookBody("segredo-de-teste", body);
    expect(verifyWebhookSignature("segredo-de-teste", body, signature)).toBe(true);
    expect(verifyWebhookSignature("segredo-de-teste", body, "00")).toBe(false);
    expect(verifyWebhookSignature("", body, signature)).toBe(false);
  });
});
