import { randomUUID } from "node:crypto";
import type { SessionContext } from "@/lib/session-context";
import { withWorkshopSchema } from "@/lib/workshop-db";
import {
  addDaysIso,
  formatIsoDatePt,
  isoDateInTimeZone,
  toIsoDate,
  weekdayFromIsoDate,
  type Period,
} from "@/lib/workshop-time";
import { median } from "@/lib/estimates";
import { isWorkOrderDelayed } from "@/lib/dashboard";
import {
  availabilityFindingFingerprint,
  capacityFindingFingerprint,
  delayedWorkOrderFingerprint,
  isPlanningFindingKind,
  overloadFindingFingerprint,
  promisedAtFingerprintPart,
  type PlanningFinding,
  type PlanningFindingKind,
} from "@/lib/planning-findings";
import { capacityForRange, getWorkshopWindows } from "@/modules/planning/capacity";
import {
  getWorkSchedule,
  listCapacityMechanics,
  listWorkSchedulesBetween,
} from "@/modules/planning/repo";
import { getCustomer } from "@/modules/customers/repo";
import { getWorkOrder, listOpenWorkOrders } from "@/modules/work-orders/repo";

export type PlanningSuggestion = {
  id: string;
  fingerprint: string;
  kind: string;
  title: string;
  details: string;
  schedule_id: string | null;
  work_order_id: string | null;
  suggested_date: string | null;
  suggested_period: string | null;
  suggested_mechanic_id: string | null;
  suggested_duration_minutes: number | null;
  status: string;
};

type PlanningSuggestionRow = Omit<PlanningSuggestion, "suggested_date"> & {
  suggested_date: Date | string | null;
};

function fromRow(row: PlanningSuggestionRow): PlanningSuggestion {
  return {
    ...row,
    suggested_date: row.suggested_date ? toIsoDate(row.suggested_date) : null,
  };
}

function fingerprint(parts: Array<string | number | null>) {
  return parts.map((part) => String(part ?? "")).join("|");
}

function mechanicAvailable(
  mechanic: Awaited<ReturnType<typeof listCapacityMechanics>>[number],
  isoDate: string,
  period: Period,
  windows: Awaited<ReturnType<typeof getWorkshopWindows>>,
  timeZone: string,
) {
  if (!mechanic.active) {
    return false;
  }
  const weekday = weekdayFromIsoDate(isoDate);
  const window = windows.hoursOn(isoDate)[period];
  if (!window) {
    return false;
  }
  const hasSlot = mechanic.availability.some(
    (slot) =>
      slot.weekday === weekday &&
      slot.startTime < window.end &&
      slot.endTime > window.start,
  );
  if (!hasSlot && mechanic.availability.length > 0) {
    return false;
  }
  return !mechanic.absences.some((absence) => {
    const start = isoDateInTimeZone(absence.startsAt, timeZone);
    const end = isoDateInTimeZone(absence.endsAt, timeZone);
    return start <= isoDate && isoDate <= end;
  });
}

export async function analyzePlanning(
  context: SessionContext,
  fromDate: string,
  toDate: string,
) {
  const horizonEnd = addDaysIso(toDate, 7);
  const [capacity, schedules, mechanics, windows, workOrders] = await Promise.all([
    capacityForRange(context, fromDate, horizonEnd),
    listWorkSchedulesBetween(context, fromDate, horizonEnd),
    listCapacityMechanics(context),
    getWorkshopWindows(context.workshopId),
    listOpenWorkOrders(context),
  ]);

  const findings: PlanningFinding[] = [];
  const drafts: Omit<PlanningSuggestion, "id" | "status">[] = [];
  const findingOrder: Record<string, number> = {
    sobrecarga: 0,
    atraso: 1,
    disponibilidade: 2,
    capacidade: 3,
  };
  const periodLabel = (period: string) => (period === "tarde" ? "tarde" : "manhã");

  for (const [date, periods] of Object.entries(capacity.days)) {
    if (date < fromDate || date > toDate) {
      continue;
    }
    for (const period of ["manha", "tarde"] as const) {
      const snapshot = periods[period];
      if (snapshot.level === "over") {
        findings.push(
          emptyFinding({
            kind: "sobrecarga",
            fingerprint: overloadFindingFingerprint(date, period),
            title: `Sobrecarga em ${formatIsoDatePt(date)} (${period === "tarde" ? "tarde" : "manhã"})`,
            details: `Ocupação ${snapshot.occupancyPercent}% · ${snapshot.occupiedMinutes} min ocupados de ${snapshot.availableMinutes} min.`,
            workDate: date,
            period,
          }),
        );
      } else if (snapshot.freeMinutes >= 60) {
        findings.push(
          emptyFinding({
            kind: "capacidade",
            fingerprint: capacityFindingFingerprint(date, period),
            title: `Capacidade livre em ${formatIsoDatePt(date)} (${period === "tarde" ? "tarde" : "manhã"})`,
            details: `${snapshot.freeMinutes} min livres.`,
            workDate: date,
            period,
          }),
        );
      }
    }
  }

  const db = await withWorkshopSchema(context);
  for (const workOrder of workOrders) {
    if (
      isWorkOrderDelayed({
        status: workOrder.status,
        promisedAt: workOrder.promised_at,
      })
    ) {
      const customer = await getCustomer(context, workOrder.customer_id);
      const hasContact = Boolean(
        customer?.email?.trim() ||
          customer?.mobile?.trim() ||
          customer?.phone?.trim(),
      );
      const communications = await db.query<{ id: string }>(
        `SELECT id FROM ${db.table("communication_messages")}
         WHERE customer_id = $1
         LIMIT 1`,
        workOrder.customer_id,
      );
      findings.push(
        emptyFinding({
          kind: "atraso",
          fingerprint: delayedWorkOrderFingerprint(
            workOrder.id,
            workOrder.promised_at,
          ),
          title: `Folha atrasada ${workOrder.number}`,
          details: `${workOrder.customer_name} · ${workOrder.plate}. A data prometida já passou e a folha continua aberta.`,
          workOrderId: workOrder.id,
          customerId: workOrder.customer_id,
          promisedAt: promisedAtFingerprintPart(workOrder.promised_at),
          hasCommunications: communications.length > 0,
          hasContact,
        }),
      );
    }
  }

  const openSchedules = schedules.filter(
    (item) => item.status === "planeado" && item.work_date >= fromDate && item.work_date <= toDate,
  );

  for (const schedule of openSchedules) {
    if (!schedule.mechanic_id) {
      continue;
    }
    const mechanic = mechanics.find((item) => item.id === schedule.mechanic_id);
    const period = schedule.period === "tarde" ? "tarde" : "manha";
    if (
      mechanic &&
      !mechanicAvailable(
        mechanic,
        schedule.work_date,
        period,
        windows,
        context.timezone,
      )
    ) {
      findings.push(
        emptyFinding({
          kind: "disponibilidade",
          fingerprint: availabilityFindingFingerprint(
            schedule.id,
            schedule.work_date,
            period,
            schedule.mechanic_id,
          ),
          title: `Conflito de disponibilidade: ${schedule.plate}`,
          details: `${schedule.mechanic_name ?? "Mecânico"} não está disponível em ${formatIsoDatePt(schedule.work_date)}.`,
          scheduleId: schedule.id,
          workDate: schedule.work_date,
          period,
          mechanicId: schedule.mechanic_id,
        }),
      );
      const alternative = mechanics.find(
        (item) =>
          item.id !== schedule.mechanic_id &&
          mechanicAvailable(
            item,
            schedule.work_date,
            schedule.period === "tarde" ? "tarde" : "manha",
            windows,
            context.timezone,
          ),
      );
      if (alternative) {
        drafts.push({
          fingerprint: fingerprint([
            "reatribuir",
            schedule.id,
            alternative.id,
            schedule.work_date,
            schedule.period,
          ]),
          kind: "reatribuir",
          title: `Reatribuir ${schedule.plate} de ${formatIsoDatePt(schedule.work_date)} (${periodLabel(schedule.period)})`,
          details: `Passar o trabalho interno de ${schedule.mechanic_name ?? "mecânico"} para outro mecânico disponível. A marcação do cliente não é alterada.`,
          schedule_id: schedule.id,
          work_order_id: null,
          suggested_date: schedule.work_date,
          suggested_period: schedule.period,
          suggested_mechanic_id: alternative.id,
          suggested_duration_minutes: schedule.duration_minutes,
        });
      }
    }
  }

  for (const schedule of openSchedules) {
    const period = schedule.period === "tarde" ? "tarde" : "manha";
    const snapshot = capacity.days[schedule.work_date]?.[period];
    if (!snapshot || snapshot.level !== "over") {
      continue;
    }
    const destination = findFreeSlot(
      capacity.days,
      schedule.work_date,
      period,
      schedule.duration_minutes,
      horizonEnd,
    );
    if (!destination) {
      continue;
    }
    drafts.push({
      fingerprint: fingerprint([
        "mover",
        schedule.id,
        destination.date,
        destination.period,
      ]),
      kind: "mover",
      title: `Mover ${schedule.plate} de ${formatIsoDatePt(schedule.work_date)} (${periodLabel(schedule.period)}) para ${formatIsoDatePt(destination.date)}`,
      details: `O período atual está sobrecarregado. A sugestão muda só o planeamento interno para ${destination.period === "tarde" ? "a tarde" : "a manhã"}.`,
      schedule_id: schedule.id,
      work_order_id: null,
      suggested_date: destination.date,
      suggested_period: destination.period,
      suggested_mechanic_id: schedule.mechanic_id,
      suggested_duration_minutes: schedule.duration_minutes,
    });
  }

  for (const schedule of openSchedules) {
    if (!schedule.appointment_id) {
      continue;
    }
    const services = await db.query<{ service_id: string | null }>(
      `SELECT service_id FROM ${db.table("appointment_services")} WHERE appointment_id = $1`,
      schedule.appointment_id,
    );
    const serviceIds = services
      .map((item) => item.service_id)
      .filter((id): id is string => Boolean(id));
    if (serviceIds.length === 0) {
      continue;
    }
    let historical = 0;
    let samples = 0;
    for (const serviceId of serviceIds) {
      const rows = await db.query<{ actual_minutes: number }>(
        `SELECT svc.actual_minutes
         FROM ${db.table("work_order_services")} svc
         JOIN ${db.table("work_orders")} w ON w.id = svc.work_order_id
         WHERE svc.service_id = $1
           AND w.status = 'concluida'
           AND svc.actual_minutes > 0
           AND COALESCE(svc.estimate_excluded, false) = false
         ORDER BY w.completed_at DESC
         LIMIT 8`,
        serviceId,
      );
      const value = median(rows.map((row) => row.actual_minutes));
      if (value != null) {
        historical += Math.round(value);
        samples += rows.length;
      }
    }
    if (samples === 0 || Math.abs(historical - schedule.duration_minutes) < 15) {
      continue;
    }
    drafts.push({
      fingerprint: fingerprint(["duracao", schedule.id, historical]),
      kind: "duracao",
      title: `Ajustar duração de ${schedule.plate} em ${formatIsoDatePt(schedule.work_date)} (${periodLabel(schedule.period)})`,
      details: `O histórico sugere ${historical} min e o planeamento interno tem ${schedule.duration_minutes} min. A marcação do cliente mantém-se.`,
      schedule_id: schedule.id,
      work_order_id: null,
      suggested_date: schedule.work_date,
      suggested_period: schedule.period,
      suggested_mechanic_id: schedule.mechanic_id,
      suggested_duration_minutes: historical,
    });
  }

  const suggestions: PlanningSuggestion[] = [];
  for (const draft of drafts.slice(0, 12)) {
    const existing = await db.query<PlanningSuggestionRow>(
      `SELECT * FROM ${db.table("planning_suggestions")} WHERE fingerprint = $1`,
      draft.fingerprint,
    );
    if (existing[0]?.status === "rejeitada" || existing[0]?.status === "aprovada") {
      continue;
    }
    if (existing[0]?.status === "pendente") {
      await db.execute(
        `UPDATE ${db.table("planning_suggestions")}
         SET title = $2, details = $3
         WHERE id = $1 AND status = 'pendente'`,
        existing[0].id,
        draft.title,
        draft.details,
      );
    }
    if (!existing[0]) {
      const id = randomUUID();
      await db.execute(
        `INSERT INTO ${db.table("planning_suggestions")} (
          id, fingerprint, kind, title, details, schedule_id, work_order_id,
          suggested_date, suggested_period, suggested_mechanic_id,
          suggested_duration_minutes, status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9,$10,$11,'pendente')
        ON CONFLICT (fingerprint) DO NOTHING`,
        id,
        draft.fingerprint,
        draft.kind,
        draft.title,
        draft.details,
        draft.schedule_id,
        draft.work_order_id,
        draft.suggested_date,
        draft.suggested_period,
        draft.suggested_mechanic_id,
        draft.suggested_duration_minutes,
      );
      const stored = await db.query<PlanningSuggestionRow>(
        `SELECT * FROM ${db.table("planning_suggestions")} WHERE fingerprint = $1`,
        draft.fingerprint,
      );
      if (stored[0]?.status === "pendente") {
        suggestions.push(fromRow(stored[0]));
      }
    } else {
      suggestions.push({
        ...fromRow(existing[0]),
        title: draft.title,
        details: draft.details,
      });
    }
  }

  const dismissed = await db.query<{ fingerprint: string }>(
    `SELECT fingerprint FROM ${db.table("planning_suggestions")}
     WHERE status = 'rejeitada'`,
  );
  const dismissedFingerprints = new Set(
    dismissed.map((row) => row.fingerprint),
  );
  const visibleFindings = findings.filter(
    (finding) => !dismissedFingerprints.has(finding.fingerprint),
  );

  visibleFindings.sort(
    (left, right) =>
      (findingOrder[left.kind] ?? 9) - (findingOrder[right.kind] ?? 9),
  );

  return { findings: visibleFindings, suggestions };
}

function emptyFinding(
  input: Partial<PlanningFinding> &
    Pick<PlanningFinding, "kind" | "fingerprint" | "title" | "details">,
): PlanningFinding {
  return {
    workOrderId: null,
    customerId: null,
    scheduleId: null,
    workDate: null,
    period: null,
    mechanicId: null,
    promisedAt: null,
    hasCommunications: false,
    hasContact: false,
    ...input,
  };
}

export async function findLivePlanningFinding(
  context: SessionContext,
  input: {
    kind: string;
    fingerprint: string;
    workOrderId?: string | null;
    scheduleId?: string | null;
    workDate?: string | null;
    period?: string | null;
  },
): Promise<PlanningFinding | null> {
  if (!isPlanningFindingKind(input.kind)) {
    return null;
  }
  const kind: PlanningFindingKind = input.kind;

  if (kind === "atraso") {
    if (!input.workOrderId) {
      return null;
    }
    const workOrder = await getWorkOrder(context, input.workOrderId);
    if (
      !workOrder ||
      !isWorkOrderDelayed({
        status: workOrder.status,
        promisedAt: workOrder.promised_at,
      })
    ) {
      return null;
    }
    const fingerprint = delayedWorkOrderFingerprint(
      workOrder.id,
      workOrder.promised_at,
    );
    if (fingerprint !== input.fingerprint) {
      return null;
    }
    return emptyFinding({
      kind,
      fingerprint,
      title: `Folha atrasada ${workOrder.number}`,
      details: "A data prometida já passou e a folha continua aberta.",
      workOrderId: workOrder.id,
      customerId: workOrder.customer_id,
      promisedAt: promisedAtFingerprintPart(workOrder.promised_at),
    });
  }

  if (kind === "capacidade" || kind === "sobrecarga") {
    const date = input.workDate ?? "";
    const period = input.period === "tarde" ? "tarde" : "manha";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return null;
    }
    const capacity = await capacityForRange(context, date, date);
    const snapshot = capacity.days[date]?.[period];
    if (!snapshot) {
      return null;
    }
    const fingerprint =
      kind === "capacidade"
        ? capacityFindingFingerprint(date, period)
        : overloadFindingFingerprint(date, period);
    if (fingerprint !== input.fingerprint) {
      return null;
    }
    if (kind === "capacidade" && snapshot.freeMinutes < 60) {
      return null;
    }
    if (kind === "sobrecarga" && snapshot.level !== "over") {
      return null;
    }
    return emptyFinding({
      kind,
      fingerprint,
      title:
        kind === "capacidade"
          ? `Capacidade livre em ${formatIsoDatePt(date)}`
          : `Sobrecarga em ${formatIsoDatePt(date)}`,
      details: "",
      workDate: date,
      period,
    });
  }

  if (!input.scheduleId) {
    return null;
  }
  const schedule = await getWorkSchedule(context, input.scheduleId);
  if (!schedule || schedule.status !== "planeado" || !schedule.mechanic_id) {
    return null;
  }
  const workDate = toIsoDate(schedule.work_date);
  const period = schedule.period === "tarde" ? "tarde" : "manha";
  const fingerprint = availabilityFindingFingerprint(
    schedule.id,
    workDate,
    period,
    schedule.mechanic_id,
  );
  if (fingerprint !== input.fingerprint) {
    return null;
  }
  const [mechanics, windows] = await Promise.all([
    listCapacityMechanics(context),
    getWorkshopWindows(context.workshopId),
  ]);
  const mechanic = mechanics.find((item) => item.id === schedule.mechanic_id);
  if (
    !mechanic ||
    mechanicAvailable(mechanic, workDate, period, windows, context.timezone)
  ) {
    return null;
  }
  return emptyFinding({
    kind,
    fingerprint,
    title: `Conflito de disponibilidade`,
    details: "",
    scheduleId: schedule.id,
    workDate,
    period,
    mechanicId: schedule.mechanic_id,
  });
}

export async function dismissPlanningFinding(
  context: SessionContext,
  finding: PlanningFinding,
  userId: string,
) {
  const db = await withWorkshopSchema(context);
  const existing = await db.query<PlanningSuggestionRow>(
    `SELECT * FROM ${db.table("planning_suggestions")} WHERE fingerprint = $1`,
    finding.fingerprint,
  );
  if (existing[0]?.status === "aprovada") {
    return;
  }
  if (existing[0]) {
    await db.execute(
      `UPDATE ${db.table("planning_suggestions")}
       SET status = 'rejeitada', decided_by = $2, decided_at = now(),
           title = $3, details = $4
       WHERE fingerprint = $1 AND status <> 'aprovada'`,
      finding.fingerprint,
      userId,
      finding.title,
      finding.details,
    );
    return;
  }
  await db.execute(
    `INSERT INTO ${db.table("planning_suggestions")} (
      id, fingerprint, kind, title, details, schedule_id, work_order_id,
      suggested_date, suggested_period, suggested_mechanic_id,
      suggested_duration_minutes, status, decided_by, decided_at
    ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9,$10,$11,'rejeitada',$12,now())
    ON CONFLICT (fingerprint) DO UPDATE
      SET status = 'rejeitada', decided_by = EXCLUDED.decided_by,
          decided_at = now()
      WHERE ${db.table("planning_suggestions")}.status <> 'aprovada'`,
    randomUUID(),
    finding.fingerprint,
    finding.kind,
    finding.title,
    finding.details,
    finding.scheduleId,
    finding.workOrderId,
    finding.workDate,
    finding.period,
    finding.mechanicId,
    null,
    userId,
  );
}

function findFreeSlot(
  days: Record<string, Record<Period, { freeMinutes: number; level: string }>>,
  fromDate: string,
  currentPeriod: Period,
  duration: number,
  horizonEnd: string,
) {
  for (let date = fromDate; date <= horizonEnd; date = addDaysIso(date, 1)) {
    for (const period of ["manha", "tarde"] as const) {
      if (date === fromDate && period === currentPeriod) {
        continue;
      }
      const snapshot = days[date]?.[period];
      if (snapshot && snapshot.level !== "over" && snapshot.freeMinutes >= duration) {
        return { date, period };
      }
    }
  }
  return null;
}

export async function getPlanningSuggestion(context: SessionContext, id: string) {
  const db = await withWorkshopSchema(context);
  const rows = await db.query<PlanningSuggestionRow>(
    `SELECT * FROM ${db.table("planning_suggestions")} WHERE id = $1`,
    id,
  );
  return rows[0] ? fromRow(rows[0]) : null;
}

export async function decidePlanningSuggestion(
  context: SessionContext,
  id: string,
  status: "aprovada" | "rejeitada",
  userId: string,
) {
  const db = await withWorkshopSchema(context);
  await db.execute(
    `UPDATE ${db.table("planning_suggestions")}
     SET status = $2, decided_by = $3, decided_at = now()
     WHERE id = $1 AND status = 'pendente'`,
    id,
    status,
    userId,
  );
}
