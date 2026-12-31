import { prisma } from "@/lib/db";
import type { SessionContext } from "@/lib/session-context";
import {
  ensureWorkshopSchema,
  workshopTable,
} from "@/lib/workshop-schema";

export async function withWorkshopSchema(context: SessionContext) {
  await ensureWorkshopSchema(prisma, context.workshopId, context.schemaName);
  return {
    schemaName: context.schemaName,
    table: (name: string) => workshopTable(context.schemaName, name),
    query: <T>(sql: string, ...values: unknown[]) =>
      prisma.$queryRawUnsafe<T[]>(sql, ...values),
    execute: (sql: string, ...values: unknown[]) =>
      prisma.$executeRawUnsafe(sql, ...values),
  };
}

export function emptyToNull(value: FormDataEntryValue | null) {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function checkboxValue(formData: FormData, name: string) {
  return formData.get(name) === "on" || formData.get(name) === "true";
}
