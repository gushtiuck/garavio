import { NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { getSessionContext } from "@/lib/session-context";
import { processIdentification } from "@/modules/recognition/service";

export async function POST(request: Request) {
  const context = await getSessionContext();
  if (!context) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!hasPermission(context.permissions, PERMISSIONS.IDENTIFICATION_WRITE)) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const formData = await request.formData();
  const file = formData.get("photo");
  const plate = String(formData.get("plate") ?? "").trim() || null;
  const vin = String(formData.get("vin") ?? "").trim() || null;

  try {
    const photo =
      file instanceof File && file.size > 0
        ? {
            mimeType: file.type,
            bytes: Buffer.from(await file.arrayBuffer()),
          }
        : null;

    const result = await processIdentification(context, { photo, plate, vin });
    await writeAuditLog({
      tenantId: context.tenantId,
      workshopId: context.workshopId,
      userId: context.userId,
      action: "identification.create",
      entity: "vehicle_identification",
      entityId: result.id,
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Não foi possível processar a identificação.",
      },
      { status: 400 },
    );
  }
}
