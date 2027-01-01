import { cleanText } from "@/lib/capture";
import type { SessionContext } from "@/lib/session-context";
import { listServices } from "@/modules/catalog/repo";
import type { insertWorkOrder } from "@/modules/work-orders/repo";

export type ServiceRequest = {
  serviceId: string | null;
  description: string;
  quantity: number;
  /** Preço sem IVA; null usa o do catálogo. */
  unitPrice: number | null;
};

/** Linhas de uma folha nova: tempo, preço e IVA vêm do catálogo quando o serviço lá está. */
export async function buildServiceLines(
  context: SessionContext,
  requests: readonly ServiceRequest[],
): Promise<{ error: string } | { lines: Parameters<typeof insertWorkOrder>[1]["services"] }> {
  const catalog = new Map(
    (await listServices(context))
      .filter((service) => service.active)
      .map((service) => [service.id, service]),
  );
  const lines: Parameters<typeof insertWorkOrder>[1]["services"] = [];
  for (const request of requests) {
    const service = request.serviceId ? catalog.get(request.serviceId) : undefined;
    if (request.serviceId && !service) {
      return { error: "Um dos serviços escolhidos já não existe no catálogo." };
    }
    const description = cleanText(request.description, 200) ?? service?.name;
    if (!description) return { error: "Descreva todos os serviços da folha." };
    lines.push({
      serviceId: service?.id ?? null,
      description,
      quantity: request.quantity,
      estimatedMinutes: service?.default_duration_minutes ?? 0,
      laborCents:
        request.unitPrice == null
          ? (service?.default_price_cents ?? 0)
          : Math.round(request.unitPrice * 100),
      partsDescription: null,
      partsCents: 0,
      discountCents: 0,
      vatRate: service ? Number(service.vat_rate) : 23,
    });
  }
  if (lines.length === 0) return { error: "Acrescente pelo menos um serviço à folha de obra." };
  return { lines };
}
