"use server";

import { z } from "zod";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { requireSessionContext } from "@/lib/session-context";
import { findDuplicates, type Duplicate } from "@/modules/duplicates/repo";

const inputSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("cliente"),
    nif: z.string().max(40).default(""),
    phone: z.string().max(40).default(""),
    mobile: z.string().max(40).default(""),
    email: z.string().max(200).default(""),
    exceptId: z.uuid().nullable().default(null),
  }),
  z.object({
    kind: z.literal("viatura"),
    plate: z.string().max(40).default(""),
    vin: z.string().max(40).default(""),
    exceptId: z.uuid().nullable().default(null),
  }),
]);

/** Só lê, e só na oficina da sessão. Serve para avisar antes de criar uma ficha repetida. */
export async function findDuplicatesAction(raw: unknown): Promise<Duplicate[]> {
  const parsed = inputSchema.safeParse(raw);
  if (!parsed.success) return [];
  const context = await requireSessionContext();
  const permission =
    parsed.data.kind === "cliente" ? PERMISSIONS.CUSTOMERS_READ : PERMISSIONS.VEHICLES_READ;
  if (!hasPermission(context.permissions, permission)) return [];
  return findDuplicates(context, parsed.data);
}
