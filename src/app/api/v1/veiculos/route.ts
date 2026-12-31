import { NextResponse } from "next/server";
import { authenticateApiRequest } from "@/lib/api-auth";
import { listVehicles } from "@/modules/vehicles/repo";

export async function GET(request: Request) {
  const auth = await authenticateApiRequest(request, "vehicles.read");
  if ("error" in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const url = new URL(request.url);
  const vehicles = await listVehicles(auth.context, url.searchParams.get("q") ?? undefined);
  return NextResponse.json({
    data: vehicles.map((vehicle) => ({
      id: vehicle.id,
      plate: vehicle.plate,
      vin: vehicle.vin,
      brand: vehicle.brand,
      model: vehicle.model,
      year: vehicle.year,
    })),
  });
}
