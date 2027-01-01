import { prisma } from "@/lib/db";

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
