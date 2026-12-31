import { cookies } from "next/headers";
import { io } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/db";
import { hasPermission, type PermissionCode } from "@/lib/permissions";

export const WORKSHOP_COOKIE = "garavio_workshop";

export type SessionContext = {
  userId: string;
  email: string;
  name: string;
  tenantId: string;
  tenantName: string;
  workshopId: string;
  workshopName: string;
  schemaName: string;
  timezone: string;
  roleCode: string;
  permissions: string[];
  workshops: { id: string; name: string }[];
};

async function listAccessibleWorkshops(input: {
  tenantId: string;
  roleCode: string;
  membershipWorkshopIds: string[];
}) {
  if (input.roleCode === "ADMINISTRADOR") {
    return prisma.workshop.findMany({
      where: { tenantId: input.tenantId, active: true },
      orderBy: { createdAt: "asc" },
    });
  }

  if (input.membershipWorkshopIds.length === 0) {
    return prisma.workshop.findMany({
      where: { tenantId: input.tenantId, active: true },
      orderBy: { createdAt: "asc" },
    });
  }

  return prisma.workshop.findMany({
    where: {
      tenantId: input.tenantId,
      active: true,
      id: { in: input.membershipWorkshopIds },
    },
    orderBy: { createdAt: "asc" },
  });
}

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
    user.memberships.find((item) => item.role.code === "ADMINISTRADOR") ??
    user.memberships[0];

  if (!membership) {
    return null;
  }

  const workshops = await listAccessibleWorkshops({
    tenantId: membership.tenantId,
    roleCode: membership.role.code,
    membershipWorkshopIds: user.memberships
      .map((item) => item.workshopId)
      .filter((id): id is string => Boolean(id)),
  });

  if (workshops.length === 0) {
    return null;
  }

  const cookieStore = await cookies();
  const selectedId = cookieStore.get(WORKSHOP_COOKIE)?.value;
  const workshop =
    workshops.find((item) => item.id === selectedId) ?? workshops[0];

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    tenantId: membership.tenantId,
    tenantName: membership.tenant.name,
    workshopId: workshop.id,
    workshopName: workshop.name,
    schemaName: workshop.schemaName,
    timezone: workshop.timezone,
    roleCode: membership.role.code,
    permissions: membership.role.permissions.map((item) => item.permission.code),
    workshops: workshops.map((item) => ({ id: item.id, name: item.name })),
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
