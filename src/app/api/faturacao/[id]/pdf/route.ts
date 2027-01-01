import { NextResponse } from "next/server";
import { readBillingPdf } from "@/lib/file-storage";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { getSessionContext } from "@/lib/session-context";
import { getBillingDocument } from "@/modules/billing/repo";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const context = await getSessionContext();
  if (!context) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!hasPermission(context.permissions, PERMISSIONS.BILLING_READ)) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const { id } = await params;
  const document = await getBillingDocument(context, id);
  if (!document?.pdf_storage_key) {
    return NextResponse.json(
      { error: "O PDF da fatura ainda não está disponível." },
      { status: 404 },
    );
  }

  try {
    const bytes = await readBillingPdf(document.pdf_storage_key);
    const filename = `${document.invoice_number ?? document.external_id ?? "fatura"}.pdf`;
    return new NextResponse(new Uint8Array(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${filename.replaceAll('"', "")}"`,
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Não foi possível ler o PDF da fatura." },
      { status: 404 },
    );
  }
}
