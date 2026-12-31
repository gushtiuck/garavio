import { prisma } from "@/lib/db";
import { hashDeviceToken } from "@/lib/token-hash";
import { hasApiScope, type ApiScope } from "@/lib/billing";
import type { WorkshopRef } from "@/modules/billing/repo";

export type ApiAuthContext = WorkshopRef & {
  apiKeyId: string;
  scopes: string[];
  tenantId: string;
  workshopName: string;
};

export async function authenticateApiRequest(
  request: Request,
  scope: ApiScope,
): Promise<{ context: ApiAuthContext } | { error: string; status: number }> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token) {
    return { error: "Indique a chave da API no cabeçalho Authorization.", status: 401 };
  }

  const apiKey = await prisma.apiKey.findUnique({
    where: { tokenHash: hashDeviceToken(token) },
    include: { workshop: true },
  });
  if (!apiKey || !apiKey.active || !apiKey.workshop.active) {
    return { error: "Chave da API inválida.", status: 401 };
  }
  if (!hasApiScope(apiKey.scopes, scope)) {
    return { error: "A chave da API não tem permissão para esta operação.", status: 403 };
  }

  await prisma.apiKey.update({
    where: { id: apiKey.id },
    data: { lastUsedAt: new Date() },
  });

  return {
    context: {
      apiKeyId: apiKey.id,
      scopes: apiKey.scopes,
      workshopId: apiKey.workshopId,
      schemaName: apiKey.workshop.schemaName,
      tenantId: apiKey.workshop.tenantId,
      workshopName: apiKey.workshop.name,
    },
  };
}
