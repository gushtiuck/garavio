"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { isValidPortugueseNif, normalizeNif } from "@/lib/nif";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission } from "@/lib/session-context";
import { checkboxValue, emptyToNull, withWorkshopTransaction } from "@/lib/workshop-db";
import { linkCaptureFromForm } from "@/modules/capture/service";
import {
  findCustomerByNif,
  getCustomer,
  insertCustomer,
  updateCustomer,
  type CustomerInput,
} from "@/modules/customers/repo";

const customerSchema = z.object({
  name: z.string().trim().min(2, "Indique o nome do cliente."),
  nif: z.string().nullable(),
  phone: z.string().nullable(),
  mobile: z.string().nullable(),
  email: z.string().email("Email inválido.").nullable(),
  address: z.string().nullable(),
  postalCode: z.string().nullable(),
  city: z.string().nullable(),
  notes: z.string().nullable(),
});

function readCustomerInput(formData: FormData): CustomerInput | { error: string } {
  const parsed = customerSchema.safeParse({
    name: formData.get("name"),
    nif: emptyToNull(formData.get("nif")),
    phone: emptyToNull(formData.get("phone")),
    mobile: emptyToNull(formData.get("mobile")),
    email: emptyToNull(formData.get("email")),
    address: emptyToNull(formData.get("address")),
    postalCode: emptyToNull(formData.get("postalCode")),
    city: emptyToNull(formData.get("city")),
    notes: emptyToNull(formData.get("notes")),
  });

  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }

  const nif = parsed.data.nif ? normalizeNif(parsed.data.nif) : null;
  if (nif && !isValidPortugueseNif(nif)) {
    return { error: "NIF inválido." };
  }

  return {
    ...parsed.data,
    nif,
    operationalSms: checkboxValue(formData, "operationalSms"),
    operationalWhatsapp: checkboxValue(formData, "operationalWhatsapp"),
    operationalTelegram: checkboxValue(formData, "operationalTelegram"),
    operationalEmail: checkboxValue(formData, "operationalEmail"),
    commercialSms: checkboxValue(formData, "commercialSms"),
    commercialWhatsapp: checkboxValue(formData, "commercialWhatsapp"),
    commercialTelegram: checkboxValue(formData, "commercialTelegram"),
    commercialEmail: checkboxValue(formData, "commercialEmail"),
    operationalConsent: checkboxValue(formData, "operationalConsent"),
    commercialConsent: checkboxValue(formData, "commercialConsent"),
  };
}

export async function createCustomerAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.CUSTOMERS_WRITE);
  const input = readCustomerInput(formData);
  if ("error" in input) {
    return input;
  }

  if (input.nif) {
    const existing = await findCustomerByNif(context, input.nif);
    if (existing) {
      return { error: "Já existe um cliente com este NIF." };
    }
  }

  let id: string;
  try {
    id = await withWorkshopTransaction(context, () => insertCustomer(context, input));
  } catch (error) {
    const existing = input.nif ? await findCustomerByNif(context, input.nif) : null;
    if (existing && `${(error as Error)?.message}`.includes("23505")) {
      id = existing.id;
    } else {
      throw error;
    }
  }
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "customer.create",
    entity: "customer",
    entityId: id,
  });
  const linked = await linkCaptureFromForm(context, formData, {
    customerId: id,
    vehicleId: null,
    workOrderId: null,
  });
  if (!linked.ok) {
    return { error: `A ficha ficou gravada, mas o original não ficou anexado. ${linked.error}` };
  }
  revalidatePath("/clientes");
  return { ok: true };
}

export async function updateCustomerAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.CUSTOMERS_WRITE);
  const id = String(formData.get("id") ?? "");
  const previous = await getCustomer(context, id);
  if (!previous) {
    return { error: "Cliente não encontrado." };
  }

  const input = readCustomerInput(formData);
  if ("error" in input) {
    return input;
  }

  if (input.nif) {
    const existing = await findCustomerByNif(context, input.nif);
    if (existing && existing.id !== id) {
      return { error: "Já existe um cliente com este NIF." };
    }
  }

  await updateCustomer(context, id, input, previous);
  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action: "customer.update",
    entity: "customer",
    entityId: id,
  });
  revalidatePath("/clientes");
  revalidatePath(`/clientes/${id}`);
  return { ok: true };
}
