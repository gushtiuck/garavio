import { formatEuros } from "@/lib/money";
import {
  buildWorkshopDocumentPdf,
  longDocumentDate,
  vatByRate,
  type DocumentPdfWorkshop,
} from "@/lib/document-pdf";
import {
  formatDuration,
  sessionDurationSeconds,
  stayDurationSeconds,
  unionDurationSeconds,
  workOrderServiceStatusLabel,
  workOrderStatusLabel,
} from "@/lib/work-orders";
import { formatIsoDatePt, zonedDateTimeParts } from "@/lib/workshop-time";
import type {
  WorkOrderPartRecord,
  WorkOrderRecord,
  WorkOrderServiceRecord,
  WorkSessionRecord,
} from "@/modules/work-orders/repo";

export type WorkOrderPdfWorkshop = DocumentPdfWorkshop;

function isoDateInZone(value: Date | string, timeZone: string) {
  const date = value instanceof Date ? value : new Date(value);
  return zonedDateTimeParts(date, timeZone).date;
}

function serviceLabor(line: WorkOrderServiceRecord) {
  return line.final_labor_cents ?? line.labor_cents;
}

function serviceParts(line: WorkOrderServiceRecord) {
  return line.final_parts_cents ?? line.parts_cents;
}

function serviceActualSeconds(
  line: WorkOrderServiceRecord,
  sessions: WorkSessionRecord[],
) {
  const fromSessions = sessions
    .filter((session) => session.work_order_service_id === line.id)
    .reduce(
      (sum, session) =>
        sum +
        (session.duration_seconds ??
          sessionDurationSeconds(session.started_at, session.ended_at)),
      0,
    );
  if (fromSessions > 0) return fromSessions;
  if (line.actual_seconds > 0) return line.actual_seconds;
  if (line.actual_minutes > 0) return line.actual_minutes * 60;
  return 0;
}

function serviceDetails(
  line: WorkOrderServiceRecord,
  sessions: WorkSessionRecord[],
) {
  const details = [workOrderServiceStatusLabel(line.status)];
  if (line.estimated_minutes > 0) {
    details.push(`${line.estimated_minutes} min`);
  }
  if (line.approved_minutes > 0 && line.approved_minutes !== line.estimated_minutes) {
    details.push(`${line.approved_minutes} min aprovados`);
  }
  const actual = serviceActualSeconds(line, sessions);
  if (actual > 0) {
    details.push(`${formatDuration(actual)} reais`);
  }
  const labor = serviceLabor(line);
  const parts = serviceParts(line);
  if (parts > 0 || line.parts_description) {
    details.push(`Mão de obra ${formatEuros(labor)}`);
    details.push(
      `Peças ${formatEuros(parts)}${
        line.parts_description ? ` (${line.parts_description})` : ""
      }`,
    );
  }
  if (line.discount_cents > 0) {
    details.push(`Desconto ${formatEuros(line.discount_cents)}`);
  }
  return details.join(" · ");
}

function partDetails(part: WorkOrderPartRecord) {
  return `Peça extra · IVA ${Number(part.vat_rate).toLocaleString("pt-PT")}%`;
}

export async function buildWorkOrderPdf(input: {
  workshop: WorkOrderPdfWorkshop;
  logo?: Buffer | null;
  workOrder: WorkOrderRecord;
  customerName: string;
  customerNif: string | null;
  plate: string;
  vehicleLabel: string;
  mechanicName: string | null;
  timezone: string;
  services: WorkOrderServiceRecord[];
  parts: WorkOrderPartRecord[];
  sessions: WorkSessionRecord[];
  damages: Array<{ description: string }>;
}) {
  const { workOrder, timezone } = input;
  const documentDate = workOrder.received_at ?? workOrder.created_at;
  const vehicle = [input.plate, input.vehicleLabel].filter(Boolean).join(" · ");
  const subtitle = workOrder.completed_at
    ? `Concluída a ${formatIsoDatePt(isoDateInZone(workOrder.completed_at, timezone))}`
    : workOrder.promised_at
      ? `Prevista ${formatIsoDatePt(isoDateInZone(workOrder.promised_at, timezone))}`
      : null;

  const staySeconds = stayDurationSeconds(
    workOrder.received_at,
    workOrder.completed_at,
  );
  const executionSeconds = unionDurationSeconds(
    input.sessions.map((session) => ({
      startedAt: session.started_at,
      endedAt: session.ended_at,
    })),
  );
  const manHoursSeconds = input.sessions.reduce(
    (sum, session) =>
      sum +
      (session.duration_seconds ??
        sessionDurationSeconds(session.started_at, session.ended_at)),
    0,
  );
  const waitSeconds = Math.max(0, staySeconds - executionSeconds);
  const hasTimes =
    Boolean(workOrder.received_at) ||
    input.sessions.length > 0 ||
    input.services.some((service) => serviceActualSeconds(service, input.sessions) > 0);

  return buildWorkshopDocumentPdf({
    workshop: input.workshop,
    logo: input.logo,
    title: "Folha de obra",
    infoTitle: `Folha de obra ${workOrder.number}`,
    statusLabel: workOrderStatusLabel(workOrder.status),
    dateText: longDocumentDate(documentDate, timezone),
    subtitle,
    customerName: input.customerName,
    customerLines: [
      input.customerNif ? `NIF ${input.customerNif}` : "",
      vehicle,
      workOrder.mileage_in != null ? `Quilometragem ${workOrder.mileage_in} km` : "",
      input.mechanicName ? `Mecânico ${input.mechanicName}` : "",
    ],
    documentNumber: workOrder.number,
    lines: [
      ...input.services.map((line) => ({
        description: line.description,
        details: serviceDetails(line, input.sessions),
        priceCents: serviceLabor(line) + serviceParts(line),
        quantity: line.quantity,
        netCents: line.net_cents,
      })),
      ...input.parts.map((part) => ({
        description: part.description,
        details: partDetails(part),
        priceCents: part.unit_cents,
        quantity: part.quantity,
        netCents: part.net_cents,
      })),
    ],
    sections: hasTimes
      ? [
          {
            title: "Tempos",
            lines: [
              `Permanência ${formatDuration(staySeconds)} · Execução ${formatDuration(executionSeconds)} · Espera ${formatDuration(waitSeconds)} · Horas-homem ${formatDuration(manHoursSeconds)}`,
            ],
          },
        ]
      : [],
    netCents: workOrder.net_cents,
    vatLines: vatByRate([...input.services, ...input.parts]),
    totalCents: workOrder.total_cents,
    notes: workOrder.notes,
    extraNotes: [
      ...(workOrder.damage_notes
        ? [{ title: "Danos à entrada", text: workOrder.damage_notes }]
        : []),
      ...(input.damages.length > 0
        ? [
            {
              title: "Danos registados",
              text: input.damages.map((damage) => damage.description).join("\n"),
            },
          ]
        : []),
    ],
  });
}
