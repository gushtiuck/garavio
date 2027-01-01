import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { readLogo } from "@/lib/file-storage";

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

/** Sem sessão: o logotipo aparece também na página de entrada e na televisão. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const tenant = UUID.test(id)
    ? await prisma.tenant.findUnique({
        where: { logoId: id },
        select: { id: true },
      })
    : null;
  const bytes = tenant ? await readLogo(tenant.id, id).catch(() => null) : null;
  if (!bytes) {
    return NextResponse.json(
      { error: "Logotipo não encontrado." },
      { status: 404 },
    );
  }
  // Cada logotipo tem o seu endereço, por isso pode ficar guardado no browser.
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
