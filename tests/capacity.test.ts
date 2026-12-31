import { describe, expect, it } from "vitest";
import {
  availableMinutesForPeriod,
  buildCapacitySnapshot,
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
});
