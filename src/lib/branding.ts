import { prisma } from "@/lib/db";
import { readLogo } from "@/lib/file-storage";
import { trimLogo } from "@/lib/logo-image";

export function logoUrl(logoId: string | null | undefined) {
  return logoId ? `/api/logotipo/${logoId}` : null;
}

/** Logotipo da empresa a que a oficina pertence; null para usar o da Garavio. */
export async function logoUrlForWorkshop(workshopId: string) {
  const workshop = await prisma.workshop.findUnique({
    where: { id: workshopId },
    select: { tenant: { select: { logoId: true } } },
  });
  return logoUrl(workshop?.tenant.logoId);
}

/** Imagem do logotipo para os PDF; null se não houver ou não se conseguir ler. */
export async function documentLogo(tenantId: string) {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { logoId: true },
  });
  if (!tenant?.logoId) return null;
  try {
    return await trimLogo(await readLogo(tenantId, tenant.logoId));
  } catch (error) {
    // Um logotipo em falta não pode impedir o documento de sair.
    console.error("Logotipo ilegível para o PDF", error);
    return null;
  }
}

/**
 * Logotipo para as páginas de entrada, onde ainda não se sabe quem entra.
 * Com mais de uma empresa na instalação fica o da Garavio.
 */
export async function installationLogoUrl() {
  const tenants = await prisma.tenant.findMany({
    take: 2,
    select: { logoId: true },
  });
  return tenants.length === 1 ? logoUrl(tenants[0].logoId) : null;
}
