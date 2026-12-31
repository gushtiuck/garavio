import { cookies } from "next/headers";
import { io } from "next/cache";
import { prisma } from "@/lib/db";
import { hashDeviceToken } from "@/lib/token-hash";
import { getSessionContext } from "@/lib/session-context";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";

export const TV_COOKIE = "garavio_tv";

export type TvContext = {
  workshopId: string;
  workshopName: string;
  schemaName: string;
  timezone: string;
  deviceId: string | null;
};

export async function getTvContext(): Promise<TvContext | null> {
  await io();
  const session = await getSessionContext();
  if (session && hasPermission(session.permissions, PERMISSIONS.TV_READ)) {
    return {
      workshopId: session.workshopId,
      workshopName: session.workshopName,
      schemaName: session.schemaName,
      timezone: session.timezone,
      deviceId: null,
    };
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(TV_COOKIE)?.value;
  if (!token) {
    return null;
  }

  const device = await prisma.tvDevice.findUnique({
    where: { tokenHash: hashDeviceToken(token) },
    include: { workshop: true },
  });

  if (!device || !device.active || !device.workshop.active) {
    return null;
  }

  await prisma.tvDevice.update({
    where: { id: device.id },
    data: { lastSeenAt: new Date() },
  });

  return {
    workshopId: device.workshop.id,
    workshopName: device.workshop.name,
    schemaName: device.workshop.schemaName,
    timezone: device.workshop.timezone,
    deviceId: device.id,
  };
}
