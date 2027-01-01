"use server";

import { revalidatePath } from "next/cache";
import { writeAuditLog } from "@/lib/audit";
import { geminiSettingsSchema } from "@/lib/gemini";
import { PERMISSIONS } from "@/lib/permissions";
import { requirePermission, type SessionContext } from "@/lib/session-context";
import { checkboxValue } from "@/lib/workshop-db";
import { isGeminiKeySet, pingGemini } from "@/modules/capture/gemini";
import { getGeminiSettings, saveGeminiSettings } from "@/modules/capture/gemini-settings";
import { ExtractionError } from "@/modules/capture/provider";

const MISSING_KEY = "Falta definir GEMINI_API_KEY no servidor e reiniciar a aplicação.";

function audit(
  context: SessionContext,
  action: string,
  metadata: Record<string, string | number | boolean | null>,
) {
  return writeAuditLog({
    tenantId: context.tenantId,
    workshopId: context.workshopId,
    userId: context.userId,
    action,
    entity: "gemini_settings",
    entityId: context.workshopId,
    metadata,
  });
}

export async function saveGeminiSettingsAction(formData: FormData) {
  const context = await requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE);
  const parsed = geminiSettingsSchema.safeParse({
    enabled: checkboxValue(formData, "enabled"),
    model: formData.get("model") ?? "",
    timeoutSeconds: formData.get("timeoutSeconds"),
    dailyLimit: formData.get("dailyLimit"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };
  }
  if (parsed.data.enabled && !isGeminiKeySet()) return { error: MISSING_KEY };

  await saveGeminiSettings(context.workshopId, parsed.data);
  await audit(context, "integrations.gemini.update", parsed.data);
  revalidatePath("/definicoes");
  return { ok: true };
}

export async function testGeminiConnectionAction() {
  const context = await requirePermission(PERMISSIONS.INTEGRATIONS_MANAGE);
  if (!isGeminiKeySet()) return { error: MISSING_KEY };
  const { model } = await getGeminiSettings(context.workshopId, context.timezone);
  try {
    await pingGemini(model);
  } catch (error) {
    const failure = error instanceof ExtractionError ? error : new ExtractionError("erro");
    await audit(context, "integrations.gemini.test", {
      ok: false,
      model,
      reason: failure.reason,
      status: failure.status,
    });
    return { error: failure.message };
  }
  await audit(context, "integrations.gemini.test", { ok: true, model });
  return { ok: true, message: `Ligação validada. O modelo ${model} está disponível.` };
}
