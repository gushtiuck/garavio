import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import {
  dateSql,
  flagSql,
  moneySql,
  searchCondition,
} from "@/lib/list-search";
import type { SessionContext } from "@/lib/session-context";
import type { PriceHistorySample, TimeHistorySample } from "@/lib/estimates";
import { minutesFromSeconds } from "@/lib/estimates";
import { withWorkshopSchema } from "@/lib/workshop-db";

type HistoryRow = {
  work_order_id: string;
  work_order_number: string;
  work_order_service_id: string;
  completed_at: Date | string;
  brand: string | null;
  model: string | null;
  engine: string | null;
  engine_code: string | null;
  fuel: string | null;
  displacement_cc: number | null;
  actual_seconds: number;
  actual_minutes: number;
  labor_cents: number;
  parts_cents: number;
  discount_cents: number;
  net_cents: number;
  session_seconds: number | string | null;
};

export async function estimateSampleSize(workshopId: string) {
  const settings = await prisma.workshopSettings.findUnique({
    where: { workshopId },
  });
  return settings?.estimateSampleSize ?? 5;
}

export async function listCompletedServiceHistory(
  context: SessionContext,
  serviceId: string,
) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<HistoryRow>(
    `SELECT w.id AS work_order_id,
            w.number AS work_order_number,
            svc.id AS work_order_service_id,
            w.completed_at,
            v.brand, v.model, v.engine, v.engine_code, v.fuel, v.displacement_cc,
            svc.actual_seconds,
            svc.actual_minutes,
            COALESCE(svc.final_labor_cents, svc.labor_cents) AS labor_cents,
            COALESCE(svc.final_parts_cents, svc.parts_cents) AS parts_cents,
            svc.discount_cents,
            svc.net_cents,
            COALESCE(SUM(sess.duration_seconds), 0) AS session_seconds
     FROM ${db.table("work_order_services")} svc
     JOIN ${db.table("work_orders")} w ON w.id = svc.work_order_id
     JOIN ${db.table("vehicles")} v ON v.id = w.vehicle_id
     LEFT JOIN ${db.table("work_sessions")} sess
       ON sess.work_order_service_id = svc.id AND sess.ended_at IS NOT NULL
     WHERE svc.service_id = $1
       AND w.status = 'concluida'
       AND svc.status = 'concluido'
       AND COALESCE(svc.estimate_excluded, false) = false
     GROUP BY w.id, w.number, svc.id, w.completed_at, v.brand, v.model, v.engine,
              v.engine_code, v.fuel, v.displacement_cc, svc.actual_seconds, svc.actual_minutes,
              svc.final_labor_cents, svc.labor_cents, svc.final_parts_cents, svc.parts_cents,
              svc.discount_cents, svc.net_cents
     ORDER BY w.completed_at DESC`,
    serviceId,
  );

  const timeSamples: TimeHistorySample[] = [];
  const priceSamples: PriceHistorySample[] = [];

  for (const row of rows) {
    const seconds = Number(row.session_seconds) || row.actual_seconds || 0;
    const minutes =
      seconds > 0 ? minutesFromSeconds(seconds) : row.actual_minutes > 0 ? row.actual_minutes : 0;
    const completedAt =
      typeof row.completed_at === "string"
        ? row.completed_at
        : row.completed_at.toISOString();
    const match = {
      brand: row.brand,
      model: row.model,
      engine: row.engine,
      engine_code: row.engine_code,
      fuel: row.fuel,
      displacement_cc: row.displacement_cc,
    };
    if (minutes > 0) {
      timeSamples.push({
        ...match,
        workOrderId: row.work_order_id,
        workOrderNumber: row.work_order_number,
        workOrderServiceId: row.work_order_service_id,
        completedAt,
        minutes,
        seconds,
      });
    }
    if (row.labor_cents >= 0 && row.net_cents >= 0) {
      priceSamples.push({
        ...match,
        workOrderId: row.work_order_id,
        workOrderNumber: row.work_order_number,
        workOrderServiceId: row.work_order_service_id,
        completedAt,
        laborCents: row.labor_cents,
        partsCents: row.parts_cents,
        netCents: row.net_cents,
      });
    }
  }

  return { timeSamples, priceSamples };
}

export async function insertTimeEstimate(
  context: SessionContext,
  input: {
    serviceId: string | null;
    vehicleId: string | null;
    quoteId: string | null;
    workOrderServiceId: string | null;
    suggestedMinutes: number;
    chosenMinutes: number | null;
    actualMinutes: number | null;
    sampleCount: number;
    hierarchyLevel: string;
    reliability: string;
    provisional: boolean;
    algorithmVersion: string;
    historyJson: string;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `INSERT INTO ${db.table("service_time_estimates")}
      (id, service_id, vehicle_id, quote_id, work_order_service_id, suggested_minutes, chosen_minutes,
       actual_minutes, sample_count, hierarchy_level, reliability, provisional, algorithm_version,
       history_json, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,now())`,
    randomUUID(),
    input.serviceId,
    input.vehicleId,
    input.quoteId,
    input.workOrderServiceId,
    input.suggestedMinutes,
    input.chosenMinutes,
    input.actualMinutes,
    input.sampleCount,
    input.hierarchyLevel,
    input.reliability,
    input.provisional,
    input.algorithmVersion,
    input.historyJson,
  );
}

export async function insertPriceEstimate(
  context: SessionContext,
  input: {
    serviceId: string | null;
    vehicleId: string | null;
    quoteId: string | null;
    workOrderServiceId: string | null;
    suggestedLaborCents: number;
    suggestedPartsCents: number;
    suggestedNetCents: number;
    chosenLaborCents: number | null;
    chosenPartsCents: number | null;
    chargedLaborCents: number | null;
    chargedPartsCents: number | null;
    sampleCount: number;
    hierarchyLevel: string;
    reliability: string;
    provisional: boolean;
    algorithmVersion: string;
    historyJson: string;
  },
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `INSERT INTO ${db.table("service_price_estimates")}
      (id, service_id, vehicle_id, quote_id, work_order_service_id, suggested_labor_cents,
       suggested_parts_cents, suggested_net_cents, chosen_labor_cents, chosen_parts_cents,
       charged_labor_cents, charged_parts_cents, sample_count, hierarchy_level, reliability,
       provisional, algorithm_version, history_json, created_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,now())`,
    randomUUID(),
    input.serviceId,
    input.vehicleId,
    input.quoteId,
    input.workOrderServiceId,
    input.suggestedLaborCents,
    input.suggestedPartsCents,
    input.suggestedNetCents,
    input.chosenLaborCents,
    input.chosenPartsCents,
    input.chargedLaborCents,
    input.chargedPartsCents,
    input.sampleCount,
    input.hierarchyLevel,
    input.reliability,
    input.provisional,
    input.algorithmVersion,
    input.historyJson,
  );
}

export async function recordActualsForQuote(
  context: SessionContext,
  quoteId: string,
  serviceId: string | null,
  actualMinutes: number,
  laborCents: number,
  partsCents: number,
) {
  if (!serviceId) {
    return;
  }
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("service_time_estimates")}
     SET actual_minutes = $3
     WHERE quote_id = $1 AND service_id = $2 AND actual_minutes IS NULL`,
    quoteId,
    serviceId,
    actualMinutes,
  );
  await db.execute(
    `UPDATE ${db.table("service_price_estimates")}
     SET charged_labor_cents = $3, charged_parts_cents = $4
     WHERE quote_id = $1 AND service_id = $2 AND charged_labor_cents IS NULL`,
    quoteId,
    serviceId,
    laborCents,
    partsCents,
  );
}

export async function listRecentEstimates(
  context: SessionContext,
  query?: string,
  limit = 20,
) {
  const db = await withWorkshopSchema(context);
  const shared = ["s.name", "v.plate", "v.plate_normalized", dateSql("e.created_at")];
  const words = [flagSql("e.provisional", "provisória")];
  const time = searchCondition(
    query,
    {
      contains: [
        ...shared,
        "e.suggested_minutes",
        "e.chosen_minutes",
        "e.actual_minutes",
      ],
      words,
    },
    2,
  );
  const price = searchCondition(
    query,
    {
      contains: [
        ...shared,
        moneySql("(e.suggested_labor_cents + e.suggested_parts_cents)"),
        moneySql("(e.chosen_labor_cents + COALESCE(e.chosen_parts_cents, 0))"),
        moneySql("(e.charged_labor_cents + COALESCE(e.charged_parts_cents, 0))"),
      ],
      words,
    },
    2,
  );
  const timeRows = await db.query<{
    id: string;
    suggested_minutes: number;
    chosen_minutes: number | null;
    actual_minutes: number | null;
    hierarchy_level: string;
    reliability: string;
    provisional: boolean;
    created_at: Date;
    service_name: string | null;
    plate: string | null;
  }>(
    `SELECT e.id, e.suggested_minutes, e.chosen_minutes, e.actual_minutes,
            e.hierarchy_level, e.reliability, e.provisional, e.created_at,
            s.name AS service_name, v.plate
     FROM ${db.table("service_time_estimates")} e
     LEFT JOIN ${db.table("service_catalog")} s ON s.id = e.service_id
     LEFT JOIN ${db.table("vehicles")} v ON v.id = e.vehicle_id
     WHERE ${time.sql}
     ORDER BY e.created_at DESC
     LIMIT $1`,
    limit,
    ...time.values,
  );
  const priceRows = await db.query<{
    id: string;
    suggested_labor_cents: number;
    suggested_parts_cents: number;
    chosen_labor_cents: number | null;
    chosen_parts_cents: number | null;
    charged_labor_cents: number | null;
    charged_parts_cents: number | null;
    hierarchy_level: string;
    reliability: string;
    provisional: boolean;
    created_at: Date;
    service_name: string | null;
    plate: string | null;
  }>(
    `SELECT e.id, e.suggested_labor_cents, e.suggested_parts_cents,
            e.chosen_labor_cents, e.chosen_parts_cents,
            e.charged_labor_cents, e.charged_parts_cents,
            e.hierarchy_level, e.reliability, e.provisional, e.created_at,
            s.name AS service_name, v.plate
     FROM ${db.table("service_price_estimates")} e
     LEFT JOIN ${db.table("service_catalog")} s ON s.id = e.service_id
     LEFT JOIN ${db.table("vehicles")} v ON v.id = e.vehicle_id
     WHERE ${price.sql}
     ORDER BY e.created_at DESC
     LIMIT $1`,
    limit,
    ...price.values,
  );
  return { timeRows, priceRows };
}

export async function setEstimateExcluded(
  context: SessionContext,
  workOrderServiceId: string,
  excluded: boolean,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("work_order_services")}
     SET estimate_excluded = $2
     WHERE id = $1`,
    workOrderServiceId,
    excluded,
  );
}
