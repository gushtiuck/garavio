import { describe, expect, it } from "vitest";
import {
  easterSunday,
  nationalHolidays,
  nationalHolidaysNextYear,
} from "@/lib/holidays";
import { computeWorkshopPeriodCapacity } from "@/lib/capacity";
import { nextServiceDay, visibleTvDays } from "@/lib/tv-board";
import {
  closureQuestion,
  outOfHoursQuestion,
} from "@/modules/workshops/closures";

describe("feriados", () => {
  it("calcula a Páscoa e os feriados que dependem dela", () => {
    expect(easterSunday(2024)).toBe("2024-03-31");
    expect(easterSunday(2025)).toBe("2025-04-20");
    expect(easterSunday(2026)).toBe("2026-04-05");
    expect(easterSunday(2027)).toBe("2027-03-28");
    const dates = Object.fromEntries(
      nationalHolidays(2027).map((item) => [item.name, item.date]),
    );
    expect(dates["Sexta-feira Santa"]).toBe("2027-03-26");
    expect(dates["Corpo de Deus"]).toBe("2027-05-27");
  });

  it("dá os feriados até à mesma data do ano seguinte", () => {
    expect(nationalHolidaysNextYear("2026-12-31")).toHaveLength(13);
    const fromMay = nationalHolidaysNextYear("2027-05-02");
    expect(fromMay[0]?.name).toBe("Corpo de Deus");
    expect(fromMay.every((item) => item.date >= "2027-05-02")).toBe(true);
    expect(fromMay.at(-1)?.date).toBe("2028-05-01");
  });

  it("avisa ao marcar num dia encerrado e deixa continuar depois de confirmar", () => {
    const formData = new FormData();
    expect(closureQuestion("2027-01-04", undefined, formData)).toBeNull();
    expect(
      closureQuestion("2027-01-01", "Ano Novo", formData)?.confirm,
    ).toContain("01/01/2027 (Ano Novo)");
    formData.set("closedDayConfirmed", "1");
    expect(closureQuestion("2027-01-01", "Ano Novo", formData)).toBeNull();
  });

  it("fora do horário também só avisa", () => {
    const formData = new FormData();
    const reason = "A oficina não abre à tarde neste dia da semana.";
    expect(outOfHoursQuestion("2027-01-02", null, formData)).toBeNull();
    expect(
      outOfHoursQuestion("2027-01-02", reason, formData)?.confirm,
    ).toBe(
      "A oficina não abre à tarde neste dia da semana (02/01/2027). Quer marcar mesmo assim?",
    );
    formData.set("closedDayConfirmed", "1");
    expect(outOfHoursQuestion("2027-01-02", reason, formData)).toBeNull();
  });

  it("um dia encerrado não tem capacidade", () => {
    const input = {
      isoDate: "2027-01-01",
      period: "manha" as const,
      timeZone: "Europe/Lisbon",
      morning: { start: "08:00", end: "13:00" },
      afternoon: { start: "14:00", end: "18:00" },
      mechanics: [{ id: "a", active: true, availability: [], absences: [] }],
      occupiedMinutes: 0,
      occupiedJobs: 0,
      config: {
        serviceDays: [1, 2, 3, 4, 5],
        pauseStart: null,
        pauseEnd: null,
        mechanicCount: 0,
        liftCount: 2,
        bayCount: 4,
        efficiencyPercent: 100,
        warnPercent: 85,
        overPercent: 100,
      },
    };
    expect(computeWorkshopPeriodCapacity(input).freeMinutes).toBe(300);
    const closed = computeWorkshopPeriodCapacity({
      ...input,
      closure: "Ano Novo",
    });
    expect(closed.freeMinutes).toBe(0);
    expect(closed.closedReason).toBe("Ano Novo");
  });

  it("o monitor TV salta os dias encerrados, exceto se tiverem trabalhos", () => {
    const serviceDays = [1, 2, 3, 4, 5, 6];
    const closed = new Set(["2027-01-01"]);
    expect(nextServiceDay("2026-12-31", serviceDays, closed)).toBe(
      "2027-01-02",
    );
    expect(visibleTvDays(["2027-01-01"], serviceDays, [], closed)).toEqual([]);
    expect(
      visibleTvDays(
        ["2027-01-01"],
        serviceDays,
        [{ date: "2027-01-01" }],
        closed,
      ),
    ).toEqual(["2027-01-01"]);
  });
});
