import { NextResponse } from "next/server";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { saveWorkshopPhoto } from "@/lib/file-storage";
import { getSessionContext } from "@/lib/session-context";
import { isPhotoKind, isWorkOrderOpen } from "@/lib/work-orders";
import {
  getWorkOrder,
  insertWorkOrderEvent,
  insertWorkOrderPhoto,
} from "@/modules/work-orders/repo";

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const context = await getSessionContext();
  if (!context) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!hasPermission(context.permissions, PERMISSIONS.WORK_ORDERS_WRITE)) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const { id } = await params;
  const workOrder = await getWorkOrder(context, id);
  if (!workOrder) {
    return NextResponse.json({ error: "Folha de obra não encontrada." }, { status: 404 });
  }
  if (!isWorkOrderOpen(workOrder.status)) {
    return NextResponse.json({ error: "A folha de obra já está concluída." }, { status: 400 });
  }

  const formData = await request.formData();
  const kind = String(formData.get("kind") ?? "");
  const file = formData.get("photo");
  if (!isPhotoKind(kind)) {
    return NextResponse.json({ error: "Indique o tipo de fotografia." }, { status: 400 });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Escolha uma fotografia." }, { status: 400 });
  }

  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    const saved = await saveWorkshopPhoto({
      schemaName: context.schemaName,
      workOrderId: workOrder.id,
      mimeType: file.type,
      bytes,
    });
    await insertWorkOrderPhoto(context, {
      id: saved.photoId,
      workOrderId: workOrder.id,
      kind,
      storageKey: saved.storageKey,
      mimeType: file.type,
    });
    await insertWorkOrderEvent(context, workOrder.id, "folha.foto", kind);
    return NextResponse.json({ id: saved.photoId });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Não foi possível guardar a fotografia." },
      { status: 400 },
    );
  }
}
