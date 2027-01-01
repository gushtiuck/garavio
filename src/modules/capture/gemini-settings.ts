import { prisma } from "@/lib/db";
import { GEMINI_DEFAULTS, type GeminiSettingsInput } from "@/lib/gemini";
import { todayInTimeZone } from "@/lib/workshop-time";

export type GeminiSettingsRecord = GeminiSettingsInput & { usedToday: number };

export async function getGeminiSettings(
  workshopId: string,
  timeZone: string,
): Promise<GeminiSettingsRecord> {
  const row = await prisma.geminiSettings.findUnique({ where: { workshopId } });
  if (!row) return { ...GEMINI_DEFAULTS, usedToday: 0 };
  return {
    enabled: row.enabled,
    model: row.model,
    timeoutSeconds: row.timeoutSeconds,
    dailyLimit: row.dailyLimit,
    usedToday: row.usageDay === todayInTimeZone(timeZone) ? row.usageCount : 0,
  };
}

export async function saveGeminiSettings(workshopId: string, data: GeminiSettingsInput) {
  await prisma.geminiSettings.upsert({
    where: { workshopId },
    update: data,
    create: { workshopId, ...data },
  });
}

/** Conta um pedido numa só instrução, para dois pedidos ao mesmo tempo não passarem do limite. */
export async function reserveGeminiRequest(workshopId: string, timeZone: string) {
  const today = todayInTimeZone(timeZone);
  const changed = await prisma.$executeRaw`
    UPDATE gemini_settings
    SET usage_count = CASE WHEN usage_day = ${today} THEN usage_count + 1 ELSE 1 END,
        usage_day = ${today}
    WHERE workshop_id = ${workshopId}::uuid AND enabled
      AND (usage_day <> ${today} OR usage_count < daily_limit)`;
  return changed === 1;
}
