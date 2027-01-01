import { describe, expect, it } from "vitest";
import {
  availableMinutesForPeriod,
  buildCapacitySnapshot,
  computeWorkshopPeriodCapacity,
  mechanicWouldOverload,
  projectedCapacityLevel,
} from "@/lib/capacity";

describe("capacidade da oficina", () => {
  it("soma horas-homem da manhã e desconta ausências", () => {
    const available = availableMinutesForPeriod({
      isoDate: "2026-12-31",
      period: "manha",
      timeZone: "Europe/Lisbon",
      morning: { start: "08:00", end: "13:00" },
      afternoon: { start: "14:00", end: "18:00" },
      mechanics: [
        {
          id: "a",
          active: true,
          availability: [{ weekday: 4, startTime: "08:00", endTime: "12:00" }],
          absences: [],
        },
        {
          id: "b",
          active: true,
          availability: [{ weekday: 4, startTime: "08:00", endTime: "13:00" }],
          absences: [
            {
              startsAt: new Date("2026-12-31T08:00:00.000Z"),
              endsAt: new Date("2026-12-31T10:00:00.000Z"),
            },
          ],
        },
      ],
    });

    expect(available).toBe(4 * 60 + 3 * 60);
  });

  it("marca sobrecarga quando a ocupação passa o limite", () => {
    const snapshot = buildCapacitySnapshot({
      availableMinutes: 12 * 60,
      occupiedMinutes: 15 * 60,
      warnPercent: 85,
      overPercent: 100,
    });

    expect(snapshot.overtimeMinutes).toBe(180);
    expect(snapshot.level).toBe("over");
  });

  it("aplica eficiência, elevadores e baias no cálculo central", () => {
    const snapshot = computeWorkshopPeriodCapacity({
      isoDate: "2026-12-28",
      period: "manha",
      timeZone: "Europe/Lisbon",
      morning: { start: "08:00", end: "13:00" },
      afternoon: { start: "14:00", end: "18:00" },
      mechanics: [
        {
          id: "a",
          active: true,
          availability: [{ weekday: 1, startTime: "08:00", endTime: "13:00" }],
          absences: [],
        },
      ],
      occupiedMinutes: 60,
      occupiedJobs: 1,
      config: {
        serviceDays: [1, 2, 3, 4, 5],
        pauseStart: null,
        pauseEnd: null,
        mechanicCount: 1,
        liftCount: 1,
        bayCount: 2,
        efficiencyPercent: 80,
        warnPercent: 85,
        overPercent: 100,
      },
    });

    expect(snapshot.availableMinutes).toBe(240);
    expect(snapshot.liftAvailableMinutes).toBe(240);
    expect(snapshot.bayCount).toBe(2);
    expect(snapshot.level).toBe("ok");
  });

  it("bloqueia sobrelotação quando o período já está no limite", () => {
    const snapshot = computeWorkshopPeriodCapacity({
      isoDate: "2026-12-28",
      period: "manha",
      timeZone: "Europe/Lisbon",
      morning: { start: "08:00", end: "13:00" },
      afternoon: { start: "14:00", end: "18:00" },
      mechanics: [
        {
          id: "a",
          active: true,
          availability: [{ weekday: 1, startTime: "08:00", endTime: "13:00" }],
          absences: [],
        },
      ],
      occupiedMinutes: 240,
      occupiedJobs: 2,
      config: {
        serviceDays: [1, 2, 3, 4, 5],
        pauseStart: null,
        pauseEnd: null,
        mechanicCount: 1,
        liftCount: 1,
        bayCount: 2,
        efficiencyPercent: 80,
        warnPercent: 85,
        overPercent: 100,
      },
    });

    expect(snapshot.level).toBe("over");
    expect(projectedCapacityLevel(snapshot, 30, 1, 85, 100)).toBe("over");
  });

  it("zera a capacidade fora dos dias de serviço", () => {
    const snapshot = computeWorkshopPeriodCapacity({
      isoDate: "2026-12-27",
      period: "manha",
      timeZone: "Europe/Lisbon",
      morning: { start: "08:00", end: "13:00" },
      afternoon: { start: "14:00", end: "18:00" },
      mechanics: [
        {
          id: "a",
          active: true,
          availability: [],
          absences: [],
        },
      ],
      occupiedMinutes: 0,
      occupiedJobs: 0,
      config: {
        serviceDays: [1, 2, 3, 4, 5],
        pauseStart: null,
        pauseEnd: null,
        mechanicCount: 0,
        liftCount: 2,
        bayCount: 4,
        efficiencyPercent: 80,
        warnPercent: 85,
        overPercent: 100,
      },
    });

    expect(snapshot.availableMinutes).toBe(0);
    expect(snapshot.warnings[0]).toMatch(/dia de serviço/);
  });

  it("recusa o mesmo mecânico quando o trabalho passa as horas dele", () => {
    expect(mechanicWouldOverload(240, 180, 60)).toBe(false);
    expect(mechanicWouldOverload(240, 180, 90)).toBe(true);
    expect(mechanicWouldOverload(0, 0, 30)).toBe(true);
  });
});
