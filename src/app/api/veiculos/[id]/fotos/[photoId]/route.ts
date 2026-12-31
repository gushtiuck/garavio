import { NextResponse } from "next/server";
import { readWorkshopPhoto } from "@/lib/file-storage";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { getSessionContext } from "@/lib/session-context";
import { getVehiclePhoto } from "@/modules/recognition/repo";
import { getVehicle } from "@/modules/vehicles/repo";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string; photoId: string }> },
) {
  const context = await getSessionContext();
  if (!context) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!hasPermission(context.permissions, PERMISSIONS.VEHICLES_READ)) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const { id, photoId } = await params;
  const [vehicle, photo] = await Promise.all([
    getVehicle(context, id),
    getVehiclePhoto(context, photoId),
  ]);
  if (!vehicle || !photo || photo.vehicle_id !== vehicle.id) {
    return NextResponse.json({ error: "Fotografia não encontrada." }, { status: 404 });
  }

  try {
    const bytes = await readWorkshopPhoto(photo.storage_key);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": photo.mime_type,
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch {
    return NextResponse.json({ error: "Fotografia indisponível." }, { status: 404 });
  }
}
