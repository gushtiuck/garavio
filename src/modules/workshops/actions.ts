"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission } from "@/lib/session-context";
import {
  ensureWorkshopSchema,
  schemaNameForWorkshop,
} from "@/lib/workshop-schema";

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

const workshopSchema = z.object({
  name: z.string().trim().min(2, "Indique o nome da oficina."),
  nif: z.string().trim().optional(),
  address: z.string().trim().optional(),
  postalCode: z.string().trim().optional(),
  city: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  email: z.string().trim().email("Email inválido.").optional().or(z.literal("")),
  timezone: z.string().trim().min(1).default("Europe/Lisbon"),
});

const settingsSchema = z.object({
  morningStart: z.string().regex(timePattern, "Hora de manhã inválida."),
  morningEnd: z.string().regex(timePattern, "Hora de manhã inválida."),
  afternoonStart: z.string().regex(timePattern, "Hora de tarde inválida."),
  afternoonEnd: z.string().regex(timePattern, "Hora de tarde inválida."),
  capacityWarnPercent: z.coerce.number().int().min(1).max(200),
  capacityOverPercent: z.coerce.number().int().min(1).max(300),
  estimateSampleSize: z.coerce.number().int().min(1).max(50),
  identificationPhotoRetentionDays: z.coerce.number().int().min(1).max(3650),
});

function maxWorkshops() {
  const raw = process.env.MAX_WORKSHOPS ?? "10";
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 10;
}

function readWorkshopForm(formData: FormData) {
  return workshopSchema.safeParse({
    name: formData.get("name"),
    nif: formData.get("nif") || undefined,
    address: formData.get("address") || undefined,
    postalCode: formData.get("postalCode") || undefined,
    city: formData.get("city") || undefined,
    phone: formData.get("phone") || undefined,
    email: formData.get("email") || "",
    timezone: formData.get("timezone") || "Europe/Lisbon",
  });
}

export async function updateWorkshopAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORKSHOP_WRITE);
  const parsed = readWorkshopForm(formData);

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const workshop = await prisma.workshop.findFirst({
    where: { id: context.workshopId, tenantId: context.tenantId },
  });

  if (!workshop) {
    return { error: "Oficina não encontrada." };
  }

  await prisma.workshop.update({
    where: { id: workshop.id },
    data: {
      name: parsed.data.name,
      nif: parsed.data.nif || null,
      address: parsed.data.address || null,
      postalCode: parsed.data.postalCode || null,
      city: parsed.data.city || null,
      phone: parsed.data.phone || null,
      email: parsed.data.email || null,
      timezone: parsed.data.timezone,
    },
  });

  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: workshop.id,
    userId: context.userId,
    action: "workshop.update",
    entity: "workshop",
    entityId: workshop.id,
  });

  revalidatePath("/definicoes");
  revalidatePath("/painel");
  return { ok: true };
}

export async function updateWorkshopSettingsAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.SETTINGS_WRITE);
  const parsed = settingsSchema.safeParse({
    morningStart: formData.get("morningStart"),
    morningEnd: formData.get("morningEnd"),
    afternoonStart: formData.get("afternoonStart"),
    afternoonEnd: formData.get("afternoonEnd"),
    capacityWarnPercent: formData.get("capacityWarnPercent"),
    capacityOverPercent: formData.get("capacityOverPercent"),
    estimateSampleSize: formData.get("estimateSampleSize"),
    identificationPhotoRetentionDays: formData.get(
      "identificationPhotoRetentionDays",
    ),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  await prisma.workshopSettings.upsert({
    where: { workshopId: context.workshopId },
    update: parsed.data,
    create: { workshopId: context.workshopId, ...parsed.data },
  });

  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "workshop.settings_update",
    entity: "workshop_settings",
    entityId: context.workshopId,
  });

  revalidatePath("/definicoes");
  return { ok: true };
}

export async function createWorkshopAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.WORKSHOP_WRITE);
  const activeCount = await prisma.workshop.count({
    where: { tenantId: context.tenantId, active: true },
  });

  if (activeCount >= maxWorkshops()) {
    return {
      error: "Foi atingido o limite de oficinas desta instalação.",
    };
  }

  const parsed = readWorkshopForm(formData);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const workshopId = randomUUID();
  const schemaName = schemaNameForWorkshop(workshopId);

  const workshop = await prisma.workshop.create({
    data: {
      id: workshopId,
      tenantId: context.tenantId,
      schemaName,
      name: parsed.data.name,
      nif: parsed.data.nif || null,
      address: parsed.data.address || null,
      postalCode: parsed.data.postalCode || null,
      city: parsed.data.city || null,
      phone: parsed.data.phone || null,
      email: parsed.data.email || null,
      timezone: parsed.data.timezone,
      settings: { create: {} },
    },
  });

  await ensureWorkshopSchema(prisma, workshop.id, schemaName);

  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: workshop.id,
    userId: context.userId,
    action: "workshop.create",
    entity: "workshop",
    entityId: workshop.id,
  });

  revalidatePath("/definicoes");
  return { ok: true };
}
