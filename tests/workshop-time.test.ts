import { describe, expect, it } from "vitest";
import { toIsoDate, zonedLocalToDate, dateTimeInputValue } from "@/lib/workshop-time";

describe("toIsoDate", () => {
  it("converte a data civil que vem da base de dados", () => {
    expect(toIsoDate(new Date(2026, 11, 31))).toBe("2026-12-31");
  });

  it("aceita texto com ou sem hora", () => {
    expect(toIsoDate("2026-12-31")).toBe("2026-12-31");
    expect(toIsoDate("2026-12-31T10:00:00Z")).toBe("2026-12-31");
  });

  it("lê a meia-noite UTC de uma coluna DATE sem mudar o dia civil", () => {
    expect(toIsoDate(new Date("2026-12-31T00:00:00.000Z"))).toBe("2026-12-31");
  });
});

describe("hora da oficina", () => {
  it("lê e escreve datetime-local no fuso de Lisboa", () => {
    const instant = zonedLocalToDate("2026-07-01T10:30", "Europe/Lisbon");
    expect(instant.toISOString()).toBe("2026-07-01T09:30:00.000Z");
    expect(dateTimeInputValue(instant, "Europe/Lisbon")).toBe("2026-07-01T10:30");
  });
});
