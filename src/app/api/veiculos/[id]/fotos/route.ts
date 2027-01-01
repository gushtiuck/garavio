import { NextResponse } from "next/server";
import { saveVehicleFile } from "@/lib/file-storage";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { getSessionContext } from "@/lib/session-context";
import { inspectVehicleFile } from "@/lib/vehicle-files";
import {
  VEHICLE_PHOTO_KIND_ATTACHMENT,
  VEHICLE_PHOTO_KIND_PRIMARY,
} from "@/lib/vehicle-photos";
import {
  insertVehicleFilePhoto,
  setVehiclePrimaryPhoto,
} from "@/modules/recognition/repo";
import { getVehicle } from "@/modules/vehicles/repo";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const context = await getSessionContext();
  if (!context) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!hasPermission(context.permissions, PERMISSIONS.VEHICLES_WRITE)) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const { id } = await params;
  const vehicle = await getVehicle(context, id);
  if (!vehicle) {
    return NextResponse.json({ error: "Veículo não encontrado." }, { status: 404 });
  }

  const formData = await request.formData();
  const role = String(formData.get("role") ?? "anexo");
  const file = formData.get("photo");
  if (role !== "principal" && role !== "anexo") {
    return NextResponse.json({ error: "Indique se é a foto principal ou um anexo." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Escolha um ficheiro." }, { status: 400 });
  }

  try {
    const inspected = await inspectVehicleFile(
      Buffer.from(await file.arrayBuffer()),
      { imagesOnly: role === "principal" },
    );
    const saved = await saveVehicleFile({
      schemaName: context.schemaName,
      vehicleId: vehicle.id,
      mimeType: inspected.mimeType,
      bytes: inspected.bytes,
    });
    const kind =
      role === "principal"
        ? VEHICLE_PHOTO_KIND_PRIMARY
        : inspected.mimeType === "application/pdf"
          ? "documento"
          : VEHICLE_PHOTO_KIND_ATTACHMENT;
    await insertVehicleFilePhoto(context, {
      id: saved.photoId,
      vehicleId: vehicle.id,
      storageKey: saved.storageKey,
      mimeType: inspected.mimeType,
      kind,
    });
    if (role === "principal") {
      await setVehiclePrimaryPhoto(context, vehicle.id, saved.photoId);
    }
    return NextResponse.json({ id: saved.photoId });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Não foi possível guardar o ficheiro.",
      },
      { status: 400 },
    );
  }
}
