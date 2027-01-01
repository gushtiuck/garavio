import { describe, expect, it } from "vitest";
import {
  appointmentProgress,
  isAppointmentDelayed,
  NEXT_STATUSES,
} from "@/lib/appointments";
import { startOfWeekIso, weekdayFromIsoDate } from "@/lib/workshop-time";

describe("marcações", () => {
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
