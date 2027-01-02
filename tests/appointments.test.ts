import { describe, expect, it } from "vitest";
import {
  appointmentManualNext,
  appointmentProgress,
  canManuallyChangeAppointmentStatus,
  isAppointmentDelayed,
  isCreateAppointmentStatus,
  MECHANIC_STATUSES,
  NEXT_STATUSES,
} from "@/lib/appointments";
import { startOfWeekIso, weekdayFromIsoDate } from "@/lib/workshop-time";
import {
  appointmentStatusFromOrder,
  workOrderStatusFromAppointment,
} from "@/modules/work-orders/visit-link";

describe("marcações", () => {
  it("faz a marcação acompanhar o estado da folha", () => {
    expect(appointmentStatusFromOrder("recebida", false, "confirmada")).toBe("veiculo_recebido");
    expect(appointmentStatusFromOrder("em_execucao", false, "veiculo_recebido")).toBe("em_execucao");
    expect(appointmentStatusFromOrder("pausada", false, "aguarda_pecas")).toBe("aguarda_pecas");
    expect(appointmentStatusFromOrder("concluida", false, "em_execucao")).toBe("concluida");
    expect(appointmentStatusFromOrder("concluida", true, "concluida")).toBe("entregue");
  });

  it("a entrada pela marcação abre a folha já recebida", () => {
    expect(workOrderStatusFromAppointment("veiculo_recebido")).toBe("recebida");
    expect(workOrderStatusFromAppointment("em_execucao")).toBe("em_execucao");
    expect(workOrderStatusFromAppointment("aguarda_pecas")).toBe("pausada");
    expect(workOrderStatusFromAppointment("confirmada")).toBeNull();
  });

  it("calcula o progresso a partir do estado", () => {
    expect(appointmentProgress("em_execucao")).toBe(50);
    expect(appointmentProgress("entregue")).toBe(100);
  });

  it("os botões rápidos levam da marcação à entrega e nunca cancelam", () => {
    const next = Object.values(NEXT_STATUSES).flat();
    expect(next).not.toContain("cancelada");
    expect(NEXT_STATUSES.confirmada).toEqual(["veiculo_recebido"]);
    expect(NEXT_STATUSES.em_execucao).toContain("concluida");
    expect(NEXT_STATUSES.concluida).toEqual(["entregue"]);
  });

  it("no servidor, a receção só avança um passo ou cancela", () => {
    expect(isCreateAppointmentStatus("pendente")).toBe(true);
    expect(isCreateAppointmentStatus("concluida")).toBe(false);
    expect(canManuallyChangeAppointmentStatus("pendente", "confirmada")).toBe(true);
    expect(canManuallyChangeAppointmentStatus("pendente", "em_execucao")).toBe(false);
    expect(canManuallyChangeAppointmentStatus("confirmada", "entregue")).toBe(false);
    expect(appointmentManualNext("confirmada")).toContain("cancelada");
    expect(appointmentManualNext("concluida")).not.toContain("cancelada");
    expect(MECHANIC_STATUSES.em_execucao).toEqual(["aguarda_pecas"]);
    expect(Object.values(MECHANIC_STATUSES).flat()).not.toContain("concluida");
  });

  it("assinala atraso depois do fim do período", () => {
    expect(
      isAppointmentDelayed({
        status: "confirmada",
        appointmentDate: "2026-12-31",
        period: "manha",
        today: "2026-12-31",
        nowMinutes: 13 * 60 + 5,
        morningEnd: "13:00",
        afternoonEnd: "18:00",
      }),
    ).toBe(true);
  });

  it("obtém a segunda-feira da semana", () => {
    expect(weekdayFromIsoDate("2026-12-31")).toBe(4);
    expect(startOfWeekIso("2026-12-31")).toBe("2026-12-28");
  });
});
