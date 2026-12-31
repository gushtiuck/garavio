import {
  estimatePrice,
  estimateTime,
  type PriceEstimate,
  type TimeEstimate,
} from "@/lib/estimates";
import type { SessionContext } from "@/lib/session-context";
import { getService } from "@/modules/catalog/repo";
import { getVehicle } from "@/modules/vehicles/repo";
import {
  estimateSampleSize,
  insertPriceEstimate,
  insertTimeEstimate,
  listCompletedServiceHistory,
  recordActualsForQuote,
} from "@/modules/estimates/repo";

export async function suggestForService(
  context: SessionContext,
  serviceId: string,
  vehicleId: string | null,
) {
  const service = await getService(context, serviceId);
  if (!service) {
    return null;
  }
  const vehicle = vehicleId ? await getVehicle(context, vehicleId) : null;
  const history = await listCompletedServiceHistory(context, serviceId);
  const sampleSize = await estimateSampleSize(context.workshopId);
  const match = {
    brand: vehicle?.brand ?? null,
    model: vehicle?.model ?? null,
    engine: vehicle?.engine ?? null,
    engine_code: vehicle?.engine_code ?? null,
    fuel: vehicle?.fuel ?? null,
    displacement_cc: vehicle?.displacement_cc ?? null,
  };

  return {
    service: {
      id: service.id,
      name: service.name,
      defaultMinutes: service.default_duration_minutes,
      defaultPriceCents: service.default_price_cents,
      vatRate: Number(service.vat_rate),
    },
    time: estimateTime({
      samples: history.timeSamples,
      vehicle: match,
      defaultMinutes: service.default_duration_minutes,
    }),
    price: estimatePrice({
      samples: history.priceSamples,
      vehicle: match,
      defaultLaborCents: service.default_price_cents,
      sampleSize,
    }),
    sampleSize,
  };
}

export async function persistQuoteEstimates(
  context: SessionContext,
  input: {
    quoteId: string;
    vehicleId: string;
    lines: Array<{
      serviceId: string | null;
      estimatedMinutes: number;
      laborCents: number;
      partsCents: number;
    }>;
  },
) {
  for (const line of input.lines) {
    if (!line.serviceId) {
      continue;
    }
    const suggestion = await suggestForService(context, line.serviceId, input.vehicleId);
    if (!suggestion) {
      continue;
    }
    await saveSuggestion(context, {
      serviceId: line.serviceId,
      vehicleId: input.vehicleId,
      quoteId: input.quoteId,
      time: suggestion.time,
      price: suggestion.price,
      chosenMinutes: line.estimatedMinutes,
      chosenLaborCents: line.laborCents,
      chosenPartsCents: line.partsCents,
    });
  }
}

export async function saveSuggestion(
  context: SessionContext,
  input: {
    serviceId: string;
    vehicleId: string | null;
    quoteId: string | null;
    time: TimeEstimate;
    price: PriceEstimate;
    chosenMinutes: number | null;
    chosenLaborCents: number | null;
    chosenPartsCents: number | null;
  },
) {
  await insertTimeEstimate(context, {
    serviceId: input.serviceId,
    vehicleId: input.vehicleId,
    quoteId: input.quoteId,
    workOrderServiceId: null,
    suggestedMinutes: input.time.suggestedMinutes,
    chosenMinutes: input.chosenMinutes,
    actualMinutes: null,
    sampleCount: input.time.sampleCount,
    hierarchyLevel: input.time.hierarchyLevel,
    reliability: input.time.reliability,
    provisional: input.time.provisional,
    algorithmVersion: input.time.algorithmVersion,
    historyJson: JSON.stringify(
      input.time.samples.map((sample) => ({
        workOrder: sample.workOrderNumber,
        minutes: sample.minutes,
        completedAt: sample.completedAt,
      })),
    ),
  });
  await insertPriceEstimate(context, {
    serviceId: input.serviceId,
    vehicleId: input.vehicleId,
    quoteId: input.quoteId,
    workOrderServiceId: null,
    suggestedLaborCents: input.price.suggestedLaborCents,
    suggestedPartsCents: input.price.suggestedPartsCents,
    suggestedNetCents: input.price.suggestedNetCents,
    chosenLaborCents: input.chosenLaborCents,
    chosenPartsCents: input.chosenPartsCents,
    chargedLaborCents: null,
    chargedPartsCents: null,
    sampleCount: input.price.sampleCount,
    hierarchyLevel: input.price.hierarchyLevel,
    reliability: input.price.reliability,
    provisional: input.price.provisional,
    algorithmVersion: input.price.algorithmVersion,
    historyJson: JSON.stringify(
      input.price.samples.map((sample) => ({
        workOrder: sample.workOrderNumber,
        laborCents: sample.laborCents,
        partsCents: sample.partsCents,
        netCents: sample.netCents,
        completedAt: sample.completedAt,
      })),
    ),
  });
}

export async function recordWorkOrderActuals(
  context: SessionContext,
  input: {
    quoteId: string | null;
    services: Array<{
      serviceId: string | null;
      actualMinutes: number;
      laborCents: number;
      partsCents: number;
    }>;
  },
) {
  if (!input.quoteId) {
    return;
  }
  for (const service of input.services) {
    await recordActualsForQuote(
      context,
      input.quoteId,
      service.serviceId,
      service.actualMinutes,
      service.laborCents,
      service.partsCents,
    );
  }
}
