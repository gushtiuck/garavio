import { startOfWeekIso, type Period } from "@/lib/workshop-time";

export const PLANNING_FINDING_KINDS = [
  "sobrecarga",
  "atraso",
  "disponibilidade",
  "capacidade",
] as const;

export type PlanningFindingKind = (typeof PLANNING_FINDING_KINDS)[number];

export type PlanningFinding = {
  kind: PlanningFindingKind;
  fingerprint: string;
  title: string;
  details: string;
  workOrderId: string | null;
  customerId: string | null;
  scheduleId: string | null;
  workDate: string | null;
  period: Period | null;
  mechanicId: string | null;
  promisedAt: string | null;
  hasCommunications: boolean;
  hasContact: boolean;
};

export type PlanningFindingAccess = {
  workOrdersRead: boolean;
  workOrdersWrite: boolean;
  customersRead: boolean;
  communicationsRead: boolean;
  planningRead: boolean;
  planningWrite: boolean;
  appointmentsWrite: boolean;
  availabilityRead: boolean;
};

export type PlanningFindingAction = {
  key: string;
  label: string;
  href?: string;
  dismiss?: boolean;
};

export function isPlanningFindingKind(
  value: string,
): value is PlanningFindingKind {
  return PLANNING_FINDING_KINDS.some((kind) => kind === value);
}

export function promisedAtFingerprintPart(
  value: Date | string | null | undefined,
) {
  if (!value) {
    return "";
  }
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toISOString();
}

export function delayedWorkOrderFingerprint(
  workOrderId: string,
  promisedAt: Date | string | null,
) {
  return ["atraso", workOrderId, promisedAtFingerprintPart(promisedAt)].join("|");
}

export function capacityFindingFingerprint(date: string, period: Period) {
  return ["capacidade", date, period].join("|");
}

export function overloadFindingFingerprint(date: string, period: Period) {
  return ["sobrecarga", date, period].join("|");
}

export function availabilityFindingFingerprint(
  scheduleId: string,
  date: string,
  period: string,
  mechanicId: string | null,
) {
  return ["disponibilidade", scheduleId, date, period, mechanicId ?? ""].join(
    "|",
  );
}

export function planningPeriodHref(date: string, period: Period) {
  const week = startOfWeekIso(date);
  return `/planeamento?semana=${week}&data=${date}&periodo=${period}#periodo-${date}-${period}`;
}

export function planningFindingActions(
  finding: PlanningFinding,
  access: PlanningFindingAccess,
): PlanningFindingAction[] {
  const actions: PlanningFindingAction[] = [];

  if (finding.kind === "atraso" && finding.workOrderId) {
    if (access.workOrdersRead) {
      actions.push({
        key: "open-order",
        label: "Abrir a folha",
        href: `/folhas/${finding.workOrderId}`,
      });
    }
    if (access.workOrdersWrite) {
      actions.push({
        key: "update-promised",
        label: "Atualizar data prometida",
        href: `/folhas/${finding.workOrderId}/editar`,
      });
    }
    if (
      finding.customerId &&
      ((access.communicationsRead &&
        (finding.hasCommunications || finding.hasContact)) ||
        (access.customersRead && finding.hasContact))
    ) {
      actions.push({
        key: "contact-customer",
        label: "Contactar cliente",
        href: `/clientes/${finding.customerId}`,
      });
    }
    if (access.planningWrite) {
      actions.push({
        key: "dismiss",
        label: "Marcar como tratada",
        dismiss: true,
      });
    }
    return actions;
  }

  if (finding.workDate && finding.period && access.planningRead) {
    actions.push({
      key: "open-period",
      label: "Ver este período",
      href: planningPeriodHref(finding.workDate, finding.period),
    });
  }

  if (finding.kind === "capacidade" && finding.workDate && finding.period) {
    if (access.appointmentsWrite) {
      actions.push({
        key: "create-appointment",
        label: "Criar marcação",
        href: `/marcacoes/nova?data=${finding.workDate}&periodo=${finding.period}`,
      });
    }
    if (access.planningWrite) {
      actions.push({
        key: "create-schedule",
        label: "Criar trabalho",
        href: `/planeamento/novo?data=${finding.workDate}&periodo=${finding.period}`,
      });
    }
  }

  if (finding.kind === "disponibilidade") {
    if (finding.scheduleId && access.planningWrite) {
      actions.push({
        key: "open-schedule",
        label: "Abrir o trabalho",
        href: `/planeamento/${finding.scheduleId}`,
      });
    }
    if (access.availabilityRead) {
      actions.push({
        key: "open-availability",
        label: "Ver disponibilidade",
        href: "/disponibilidade",
      });
    }
  }

  if (access.planningWrite) {
    actions.push({
      key: "dismiss",
      label: "Ignorar",
      dismiss: true,
    });
  }

  return actions;
}
