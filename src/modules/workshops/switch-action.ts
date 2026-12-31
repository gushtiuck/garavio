"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { writeAuditLog } from "@/lib/audit";
import { requireSessionContext, WORKSHOP_COOKIE } from "@/lib/session-context";

export async function switchWorkshopAction(formData: FormData) {
  const context = await requireSessionContext();
  const workshopId = String(formData.get("workshopId") ?? "");
  const workshop = context.workshops.find((item) => item.id === workshopId);
  if (!workshop) {
    redirect("/painel");
  }

  const cookieStore = await cookies();
  cookieStore.set(WORKSHOP_COOKIE, workshop.id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
  });

  await writeAuditLog({
    tenantId: context.tenantId,
    workshopId: workshop.id,
    userId: context.userId,
    action: "workshop.switch",
    entity: "workshop",
    entityId: workshop.id,
  });

  revalidatePath("/", "layout");
  redirect("/painel");
}
