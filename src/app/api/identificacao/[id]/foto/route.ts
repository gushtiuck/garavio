import { NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { readWorkshopPhoto } from "@/lib/file-storage";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { getSessionContext } from "@/lib/session-context";
import {
  getIdentification,
  getIdentificationPhoto,
} from "@/modules/recognition/repo";
import { reprocessIdentificationPhoto } from "@/modules/recognition/service";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const context = await getSessionContext();
  if (!context) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!hasPermission(context.permissions, PERMISSIONS.IDENTIFICATION_READ)) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const { id } = await params;
  const [identification, photo] = await Promise.all([
    getIdentification(context, id),
    getIdentificationPhoto(context, id),
  ]);
  if (!identification || !photo) {
    return NextResponse.json({ error: "Fotografia não encontrada." }, { status: 404 });
  }

  try {
    const bytes = await readWorkshopPhoto(photo.storage_key);
    await writeAuditLog({
      tenantId: context.tenantId,
      workshopId: context.workshopId,
      userId: context.userId,
      action: "identification.photo_read",
      entity: "vehicle_identification",
      entityId: identification.id,
    });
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

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const context = await getSessionContext();
  if (!context) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!hasPermission(context.permissions, PERMISSIONS.IDENTIFICATION_WRITE)) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const { id } = await params;
  const formData = await request.formData();
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) {
    return NextResponse.json(
      { error: "Escolha uma fotografia para repetir a captura." },
      { status: 400 },
    );
  }

  try {
    const result = await reprocessIdentificationPhoto(context, id, {
      mimeType: file.type,
      bytes: Buffer.from(await file.arrayBuffer()),
    });
    await writeAuditLog({
      tenantId: context.tenantId,
      workshopId: context.workshopId,
      userId: context.userId,
      action: "identification.recapture",
      entity: "vehicle_identification",
      entityId: id,
    });
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Não foi possível repetir a captura.",
      },
      { status: 400 },
    );
  }
}
