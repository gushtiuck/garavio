import { describe, expect, it } from "vitest";
import { computeWorkshopPeriodCapacity } from "@/lib/capacity";
import {
  closedPeriodReason,
  openWeekdays,
  readWeeklyHours,
  resolveWeeklyHours,
} from "@/lib/weekly-hours";

const common = {
  serviceDays: "1,2,3,4,5,6",
  morningStart: "08:00",
  morningEnd: "13:00",
  afternoonStart: "14:00",
  afternoonEnd: "18:00",
};
const morning = { start: "08:00", end: "13:00" };
const afternoon = { start: "14:00", end: "18:00" };
const saturdayMorning = {
  ...Object.fromEntries(
    [1, 2, 3, 4, 5].map((day) => [day, { manha: morning, tarde: afternoon }]),
  ),
  6: { manha: { start: "09:00", end: "13:00" }, tarde: null },
  7: { manha: null, tarde: null },
};

describe("horário por dia da semana", () => {
  it("usa o horário comum enquanto não houver horário por dia", () => {
    const hours = resolveWeeklyHours({ ...common, weeklyHours: null });
    expect(openWeekdays(hours)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(hours[6]).toEqual({ manha: morning, tarde: afternoon });
    expect(hours[7]).toEqual({ manha: null, tarde: null });
  });

  it("fecha só a tarde de sábado", () => {
    const hours = resolveWeeklyHours({
      ...common,
      weeklyHours: saturdayMorning,
    });
    expect(openWeekdays(hours)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(closedPeriodReason(hours[6], "manha")).toBeNull();
    expect(closedPeriodReason(hours[6], "tarde")).toMatch(/não abre à tarde/);
    expect(closedPeriodReason(hours[7], "manha")).toMatch(/dia de serviço/);
  });

  it("calcula a capacidade com o horário do próprio dia", () => {
    const hours = resolveWeeklyHours({
      ...common,
      weeklyHours: saturdayMorning,
    });
    const snapshot = (period: "manha" | "tarde") =>
      computeWorkshopPeriodCapacity({
        isoDate: "2027-01-02",
        period,
        timeZone: "Europe/Lisbon",
        morning: hours[6].manha,
        afternoon: hours[6].tarde,
        closure: closedPeriodReason(hours[6], period),
        // Sem horário próprio, o mecânico segue o da oficina, também ao sábado.
        mechanics: [{ id: "a", active: true, availability: [], absences: [] }],
        occupiedMinutes: 0,
        occupiedJobs: 0,
        config: {
          serviceDays: openWeekdays(hours),
          pauseStart: null,
          pauseEnd: null,
          mechanicCount: 0,
          liftCount: 1,
          bayCount: 2,
          efficiencyPercent: 100,
          warnPercent: 85,
          overPercent: 100,
        },
      });
    expect(snapshot("manha").availableMinutes).toBe(240);
    expect(snapshot("tarde").availableMinutes).toBe(0);
    expect(snapshot("tarde").closedReason).toMatch(/não abre à tarde/);
  });

  it("recusa horários impossíveis e diz em que dia", () => {
    const read = (day: unknown) =>
      readWeeklyHours(JSON.stringify({ ...saturdayMorning, 6: day }));
    expect(
      read({ manha: { start: "13:00", end: "09:00" }, tarde: null }),
    ).toEqual({
      error: "Sábado: o fim da manhã tem de ser depois do início.",
    });
    expect(
      read({ manha: morning, tarde: { start: "12:00", end: "18:00" } }),
    ).toEqual({
      error: "Sábado: a tarde não pode começar antes do fim da manhã.",
    });
    expect(
      read({ manha: { start: "", end: "13:00" }, tarde: null }),
    ).toHaveProperty("error");
    expect(readWeeklyHours("{}")).toEqual({
      error: "Escolha pelo menos um período de serviço.",
    });
    expect(readWeeklyHours(JSON.stringify(saturdayMorning))).toHaveProperty(
      "hours",
    );
  });
});
