import { NextResponse } from "next/server";
import { readWorkshopPhoto } from "@/lib/file-storage";
import { canUseCapture } from "@/lib/permissions";
import { getSessionContext } from "@/lib/session-context";
import { getCapture } from "@/modules/capture/repo";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const context = await getSessionContext();
  if (!context) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!canUseCapture(context.permissions)) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const { id } = await params;
  const capture = await getCapture(context, id);
  if (!capture?.storage_key) {
    return NextResponse.json({ error: "Ficheiro não encontrado." }, { status: 404 });
  }
  try {
    const bytes = await readWorkshopPhoto(capture.storage_key);
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": capture.mime_type,
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch {
    return NextResponse.json({ error: "Ficheiro indisponível." }, { status: 404 });
  }
}
