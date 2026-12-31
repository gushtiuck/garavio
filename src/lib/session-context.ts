import { io } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { hasPermission, type PermissionCode } from "@/lib/permissions";

export type SessionContext = {
  userId: string;
  email: string;
  name: string;
  tenantId: string;
  tenantName: string;
  workshopId: string;
  workshopName: string;
  schemaName: string;
  roleCode: string;
  permissions: string[];
};

export async function getSessionContext(): Promise<SessionContext | null> {
  await io();
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      memberships: {
        where: { active: true },
        include: {
          tenant: true,
          workshop: true,
          role: {
            include: {
              permissions: { include: { permission: true } },
            },
          },
        },
      },
    },
  });

  if (!user || !user.active) {
    return null;
  }

  if (session.user.sessionVersion !== user.sessionVersion) {
    return null;
  }

  const membership =
    user.memberships.find((item) => item.workshopId && item.workshop?.active) ??
    user.memberships.find((item) => item.role.code === "ADMINISTRADOR");

  if (!membership) {
    return null;
  }

  const workshop =
    membership.workshop ??
    (await prisma.workshop.findFirst({
      where: { tenantId: membership.tenantId, active: true },
      orderBy: { createdAt: "asc" },
    }));

  if (!workshop) {
    return null;
  }

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    tenantId: membership.tenantId,
    tenantName: membership.tenant.name,
    workshopId: workshop.id,
    workshopName: workshop.name,
    schemaName: workshop.schemaName,
    roleCode: membership.role.code,
    permissions: membership.role.permissions.map((item) => item.permission.code),
  };
}

export async function requireSessionContext() {
  const context = await getSessionContext();
  if (!context) {
    throw new Error("UNAUTHENTICATED");
  }
  return context;
}

export async function requirePermission(permission: PermissionCode) {
  const context = await requireSessionContext();
  if (!hasPermission(context.permissions, permission)) {
    throw new Error("FORBIDDEN");
  }
  return context;
}
