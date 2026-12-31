import { describe, expect, it } from "vitest";
import { appointmentProgress, isAppointmentDelayed } from "@/lib/appointments";
import { startOfWeekIso, weekdayFromIsoDate } from "@/lib/workshop-time";

describe("marcações", () => {
  it("calcula o progresso a partir do estado", () => {
    expect(appointmentProgress("em_execucao")).toBe(50);
    expect(appointmentProgress("entregue")).toBe(100);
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
