"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { writeAuditLog } from "@/lib/audit";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission } from "@/lib/session-context";
import { createDeviceToken, hashDeviceToken } from "@/lib/token-hash";
import { TV_COOKIE } from "@/lib/tv-context";

export async function createTvDeviceAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TV_MANAGE);
  const name = String(formData.get("name") ?? "").trim();
  if (name.length < 2) {
    return { error: "Indique o nome do dispositivo." };
  }

  const token = createDeviceToken();
  const device = await prisma.tvDevice.create({
    data: {
      workshopId: context.workshopId,
      name,
      tokenHash: hashDeviceToken(token),
    },
  });

  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "tv.device_create",
    entity: "tv_device",
    entityId: device.id,
  });

  revalidatePath("/definicoes");
  return { ok: true, token, name };
}

export async function revokeTvDeviceAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.TV_MANAGE);
  const id = String(formData.get("id") ?? "");
  const device = await prisma.tvDevice.findFirst({
    where: { id, workshopId: context.workshopId },
  });
  if (!device) {
    return { error: "Dispositivo não encontrado." };
  }

  await prisma.tvDevice.update({
    where: { id: device.id },
    data: { active: false },
  });
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "tv.device_revoke",
    entity: "tv_device",
    entityId: device.id,
  });
  revalidatePath("/definicoes");
  return { ok: true };
}

export async function loginTvAction(formData: FormData) {
  const token = String(formData.get("token") ?? "").trim();
  if (!token) {
    return { error: "Indique o código do dispositivo." };
  }

  const device = await prisma.tvDevice.findUnique({
    where: { tokenHash: hashDeviceToken(token) },
    include: { workshop: true },
  });
  if (!device || !device.active || !device.workshop.active) {
    return { error: "Código de dispositivo inválido." };
  }

  const cookieStore = await cookies();
  cookieStore.set(TV_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  await prisma.tvDevice.update({
    where: { id: device.id },
    data: { lastSeenAt: new Date() },
  });

  redirect("/tv");
}

export async function logoutTvAction() {
  const cookieStore = await cookies();
  cookieStore.delete(TV_COOKIE);
  redirect("/tv/entrar");
}
