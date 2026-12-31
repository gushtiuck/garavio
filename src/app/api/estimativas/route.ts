import { NextResponse } from "next/server";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { getSessionContext } from "@/lib/session-context";
import { reliabilityLabel } from "@/lib/estimates";
import { suggestForService } from "@/modules/estimates/engine";

export async function GET(request: Request) {
  const context = await getSessionContext();
  if (!context) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!hasPermission(context.permissions, PERMISSIONS.ESTIMATES_READ)) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const url = new URL(request.url);
  const serviceId = url.searchParams.get("serviceId") ?? "";
  const vehicleId = url.searchParams.get("vehicleId");
  if (!/^[0-9a-f-]{36}$/i.test(serviceId)) {
    return NextResponse.json({ error: "Indique o serviço." }, { status: 400 });
  }
  if (vehicleId && !/^[0-9a-f-]{36}$/i.test(vehicleId)) {
    return NextResponse.json({ error: "Veículo inválido." }, { status: 400 });
  }

  const suggestion = await suggestForService(context, serviceId, vehicleId);
  if (!suggestion) {
    return NextResponse.json({ error: "Serviço não encontrado." }, { status: 404 });
  }

  return NextResponse.json({
    service: suggestion.service,
    sampleSize: suggestion.sampleSize,
    time: {
      suggestedMinutes: suggestion.time.suggestedMinutes,
      sampleCount: suggestion.time.sampleCount,
      hierarchyLevel: suggestion.time.hierarchyLevel,
      hierarchyLabel: suggestion.time.hierarchyLabel,
      reliability: suggestion.time.reliability,
      reliabilityLabel: reliabilityLabel(suggestion.time.reliability),
      provisional: suggestion.time.provisional,
      stats: suggestion.time.stats,
      algorithmVersion: suggestion.time.algorithmVersion,
      samples: suggestion.time.samples.map((sample) => ({
        workOrderNumber: sample.workOrderNumber,
        minutes: sample.minutes,
        completedAt: sample.completedAt,
      })),
    },
    price: {
      suggestedLaborCents: suggestion.price.suggestedLaborCents,
      suggestedPartsCents: suggestion.price.suggestedPartsCents,
      suggestedNetCents: suggestion.price.suggestedNetCents,
      sampleCount: suggestion.price.sampleCount,
      hierarchyLevel: suggestion.price.hierarchyLevel,
      hierarchyLabel: suggestion.price.hierarchyLabel,
      reliability: suggestion.price.reliability,
      reliabilityLabel: reliabilityLabel(suggestion.price.reliability),
      provisional: suggestion.price.provisional,
      laborStats: suggestion.price.laborStats,
      partsStats: suggestion.price.partsStats,
      netStats: suggestion.price.netStats,
      algorithmVersion: suggestion.price.algorithmVersion,
      samples: suggestion.price.samples.map((sample) => ({
        workOrderNumber: sample.workOrderNumber,
        laborCents: sample.laborCents,
        partsCents: sample.partsCents,
        netCents: sample.netCents,
        completedAt: sample.completedAt,
      })),
    },
  });
}
