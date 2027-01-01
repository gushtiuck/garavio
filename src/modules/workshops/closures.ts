import { prisma } from "@/lib/db";
import { formatIsoDatePt, toIsoDate } from "@/lib/workshop-time";

export type WorkshopClosure = { id: string; date: string; name: string };

/** Campo que o formulário envia depois de o utilizador confirmar o aviso. */
const CONFIRMED_FIELD = "closedDayConfirmed";

export function closureDate(isoDate: string) {
  return new Date(`${isoDate}T00:00:00Z`);
}

export async function listClosures(
  workshopId: string,
  range: { from?: string; to?: string } = {},
): Promise<WorkshopClosure[]> {
  const rows = await prisma.workshopClosure.findMany({
    where: {
      workshopId,
      date: {
        gte: range.from ? closureDate(range.from) : undefined,
        lte: range.to ? closureDate(range.to) : undefined,
      },
    },
    orderBy: { date: "asc" },
  });
  return rows.map((row) => ({
    id: row.id,
    date: toIsoDate(row.date),
    name: row.name,
  }));
}

/** Nome do encerramento por data, para consulta rápida. */
export async function closureNames(
  workshopId: string,
  from: string,
  to: string,
) {
  const closures = await listClosures(workshopId, { from, to });
  return new Map(closures.map((closure) => [closure.date, closure.name]));
}

/** Pergunta a fazer antes de marcar fora do horário da semana. Não impede a marcação. */
export function outOfHoursQuestion(
  isoDate: string,
  reason: string | null,
  formData: FormData,
) {
  if (!reason || formData.get(CONFIRMED_FIELD) === "1") {
    return null;
  }
  return {
    confirm: `${reason.replace(/\.$/, "")} (${formatIsoDatePt(isoDate)}). Quer marcar mesmo assim?`,
  };
}

/** Pergunta a fazer antes de marcar num dia encerrado. Não impede a marcação. */
export function closureQuestion(
  isoDate: string,
  name: string | undefined,
  formData: FormData,
) {
  if (!name || formData.get(CONFIRMED_FIELD) === "1") {
    return null;
  }
  return {
    confirm: `A oficina está encerrada em ${formatIsoDatePt(isoDate)} (${name}). Quer marcar mesmo assim?`,
  };
}
