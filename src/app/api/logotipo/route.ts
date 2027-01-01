import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { deleteLogo, saveLogo } from "@/lib/file-storage";
import { prepareLogo } from "@/lib/logo-image";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { getSessionContext, type SessionContext } from "@/lib/session-context";

/** O caminho é público por causa da imagem; mudar o logotipo exige permissão. */
async function authorize() {
  const context = await getSessionContext();
  if (!context) {
    return {
      denied: NextResponse.json({ error: "Não autenticado." }, { status: 401 }),
    };
  }
  if (!hasPermission(context.permissions, PERMISSIONS.WORKSHOP_WRITE)) {
    return {
      denied: NextResponse.json({ error: "Sem permissão." }, { status: 403 }),
    };
  }
  return { context };
}

async function replaceLogo(context: SessionContext, logoId: string | null) {
  const { tenantId } = context;
  const previous = await prisma.tenant.findUniqueOrThrow({
    where: { id: tenantId },
    select: { logoId: true },
  });
  await prisma.tenant.update({ where: { id: tenantId }, data: { logoId } });
  if (previous.logoId) {
    // O novo já está em uso: um ficheiro antigo por apagar não é motivo de erro.
    await deleteLogo(tenantId, previous.logoId).catch(console.error);
  }
  await writeAuditLog({
    tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: logoId ? "tenant.logo_update" : "tenant.logo_remove",
    entity: "tenant",
    entityId: tenantId,
  });
  revalidatePath("/", "layout");
}

export async function POST(request: Request) {
  const { context, denied } = await authorize();
  if (denied) return denied;

  const file = (await request.formData()).get("logo");
  if (!(file instanceof File)) {
    return NextResponse.json(
      { error: "Escolha a imagem do logotipo." },
      { status: 400 },
    );
  }
  const logo = await prepareLogo(Buffer.from(await file.arrayBuffer()));
  if ("error" in logo) {
    return NextResponse.json({ error: logo.error }, { status: 400 });
  }

  const logoId = randomUUID();
  await saveLogo(context.tenantId, logoId, logo.png);
  await replaceLogo(context, logoId);
  return NextResponse.json({ id: logoId });
}

export async function DELETE() {
  const { context, denied } = await authorize();
  if (denied) return denied;
  await replaceLogo(context, null);
  return NextResponse.json({ ok: true });
}
