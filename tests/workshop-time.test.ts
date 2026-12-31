import { describe, expect, it } from "vitest";
import { toIsoDate } from "@/lib/workshop-time";

describe("toIsoDate", () => {
  it("converte a data que vem da base de dados", () => {
    expect(toIsoDate(new Date("2026-12-31T00:00:00.000Z"))).toBe("2026-12-31");
  });

  it("aceita texto com ou sem hora", () => {
    expect(toIsoDate("2026-12-31")).toBe("2026-12-31");
    expect(toIsoDate("2026-12-31T10:00:00Z")).toBe("2026-12-31");
  });
});
