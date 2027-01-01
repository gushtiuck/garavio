import { describe, expect, it } from "vitest";
import {
  capacityFindingFingerprint,
  delayedWorkOrderFingerprint,
  planningFindingActions,
  type PlanningFinding,
  type PlanningFindingAccess,
} from "@/lib/planning-findings";

const adminAccess: PlanningFindingAccess = {
  workOrdersRead: true,
  workOrdersWrite: true,
  customersRead: true,
  communicationsRead: true,
  planningRead: true,
  planningWrite: true,
  appointmentsWrite: true,
  availabilityRead: true,
};

const delayed: PlanningFinding = {
  kind: "atraso",
  fingerprint: delayedWorkOrderFingerprint(
    "wo-1",
    "2026-12-20T10:00:00.000Z",
  ),
  title: "Folha atrasada FO-1",
  details: "A data prometida já passou e a folha continua aberta.",
  workOrderId: "wo-1",
  customerId: "cu-1",
  scheduleId: null,
  workDate: null,
  period: null,
  mechanicId: null,
  promisedAt: "2026-12-20T10:00:00.000Z",
  hasCommunications: true,
  hasContact: true,
};

const freeCapacity: PlanningFinding = {
  kind: "capacidade",
  fingerprint: capacityFindingFingerprint("2026-12-28", "manha"),
  title: "Capacidade livre em 2026-12-28 (manhã)",
  details: "726 min livres.",
  workOrderId: null,
  customerId: null,
  scheduleId: null,
  workDate: "2026-12-28",
  period: "manha",
  mechanicId: null,
  promisedAt: null,
  hasCommunications: false,
  hasContact: false,
};

describe("acções do planeamento inteligente", () => {
  it("dá acções reais para uma folha atrasada", () => {
    const labels = planningFindingActions(delayed, adminAccess).map(
      (action) => action.label,
    );
    expect(labels).toEqual([
      "Abrir a folha",
      "Atualizar data prometida",
      "Contactar cliente",
      "Marcar como tratada",
    ]);
    expect(planningFindingActions(delayed, adminAccess)[0]?.href).toBe(
      "/folhas/wo-1",
    );
    expect(planningFindingActions(delayed, adminAccess)[1]?.href).toBe(
      "/folhas/wo-1/editar",
    );
  });

  it("esconde o contacto quando não há comunicações nem dados de contacto", () => {
    const labels = planningFindingActions(
      { ...delayed, hasCommunications: false, hasContact: false },
      adminAccess,
    ).map((action) => action.label);
    expect(labels).not.toContain("Contactar cliente");
  });

  it("dá acções reais para capacidade livre", () => {
    const actions = planningFindingActions(freeCapacity, adminAccess);
    expect(actions.map((action) => action.label)).toEqual([
      "Ver este período",
      "Criar marcação",
      "Criar trabalho",
      "Ignorar",
    ]);
    expect(actions[1]?.href).toBe(
      "/marcacoes/nova?data=2026-12-28&periodo=manha",
    );
  });

  it("não oferece alterações a quem só consulta o planeamento", () => {
    const labels = planningFindingActions(freeCapacity, {
      ...adminAccess,
      planningWrite: false,
      appointmentsWrite: false,
    }).map((action) => action.label);
    expect(labels).toEqual(["Ver este período"]);
  });
});
