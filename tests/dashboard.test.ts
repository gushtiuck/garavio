import { describe, expect, it } from "vitest";
import {
  dashboardRange,
  isAppointmentDelayed,
  isWorkOrderDelayed,
  varianceMinutes,
} from "@/lib/dashboard";

describe("painel e produtividade", () => {
  it("calcula o intervalo do dia, da semana e do mês", () => {
    expect(dashboardRange("dia", "2026-12-31")).toEqual({
      from: "2026-12-31",
      to: "2026-12-31",
    });
    expect(dashboardRange("semana", "2026-12-31")).toEqual({
      from: "2026-12-28",
      to: "2027-01-03",
    });
    expect(dashboardRange("mes", "2026-12-31")).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    });
  });

  it("marca como atrasada uma marcação antiga ainda pendente", () => {
    expect(
      isAppointmentDelayed({
        appointmentDate: "2026-12-30",
        status: "confirmada",
        today: "2026-12-31",
      }),
    ).toBe(true);
    expect(
      isAppointmentDelayed({
        appointmentDate: "2026-12-30",
        status: "veiculo_recebido",
        today: "2026-12-31",
      }),
    ).toBe(false);
  });

  it("marca como atrasada uma folha aberta com data prometida ultrapassada", () => {
    expect(
      isWorkOrderDelayed({
        status: "em_execucao",
        promisedAt: "2026-12-30T10:00:00.000Z",
        now: new Date("2026-12-31T10:00:00.000Z"),
      }),
    ).toBe(true);
    expect(
      isWorkOrderDelayed({
        status: "concluida",
        promisedAt: "2026-12-30T10:00:00.000Z",
        now: new Date("2026-12-31T10:00:00.000Z"),
      }),
    ).toBe(false);
  });

  it("calcula o desvio entre tempo real e previsto", () => {
    expect(varianceMinutes(90, 70)).toBe(-20);
  });
});
