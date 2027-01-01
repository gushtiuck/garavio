import { NextResponse } from "next/server";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { CAPTURE_MAX_BYTES, isCaptureOrigin } from "@/lib/capture";
import { canUseCapture } from "@/lib/permissions";
import { getSessionContext } from "@/lib/session-context";
import { CaptureError, createCapture } from "@/modules/capture/service";

const FORM_OVERHEAD = 64 * 1024;

export async function POST(request: Request) {
  const context = await getSessionContext();
  if (!context) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!canUseCapture(context.permissions)) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }
  if (Number(request.headers.get("content-length") ?? 0) > CAPTURE_MAX_BYTES + FORM_OVERHEAD) {
    return NextResponse.json(
      { error: "O ficheiro não pode passar de 8 MB." },
      { status: 413 },
    );
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    const origin = String(formData.get("origin") ?? "");
    if (!(file instanceof File) || !isCaptureOrigin(origin)) {
      return NextResponse.json({ error: "Escolha um ficheiro." }, { status: 400 });
    }
    const key = z.uuid().nullable().safeParse(formData.get("idempotencyKey"));
    if (!key.success) {
      return NextResponse.json({ error: "Pedido inválido. Repita a captura." }, { status: 400 });
    }
    const result = await createCapture(context, {
      bytes: Buffer.from(await file.arrayBuffer()),
      origin,
      idempotencyKey: key.data?.toLowerCase(),
    });
    if (!result.reused) {
      await writeAuditLog({
        tenantId: context.tenantId,
        workshopId: context.workshopId,
        userId: context.userId,
        action: "capture.create",
        entity: "smart_capture",
        entityId: result.id,
        metadata: { origin },
      });
    }
    return NextResponse.json({ id: result.id });
  } catch (error) {
    if (error instanceof CaptureError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Captura inteligente: o envio falhou.", error);
    return NextResponse.json(
      { error: "Não foi possível guardar o ficheiro. Tente de novo." },
      { status: 500 },
    );
  }
}
