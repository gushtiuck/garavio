import { describe, expect, it } from "vitest";
import {
  formatDuration,
  intervalsOverlap,
  sessionDurationSeconds,
  unionDurationSeconds,
} from "@/lib/work-orders";
import { assertSafeStorageKey } from "@/lib/file-storage";

describe("folhas de obra", () => {
  it("calcula a duração de uma sessão", () => {
    expect(
      sessionDurationSeconds(
        "2026-12-31T10:00:00.000Z",
        "2026-12-31T10:45:00.000Z",
      ),
    ).toBe(2700);
    expect(formatDuration(2700)).toBe("45 min");
    expect(formatDuration(12)).toBe("12 s");
  });

  it("une intervalos sobrepostos para o tempo de execução", () => {
    expect(
      unionDurationSeconds([
        {
          startedAt: "2026-12-31T10:00:00.000Z",
          endedAt: "2026-12-31T11:00:00.000Z",
        },
        {
          startedAt: "2026-12-31T10:30:00.000Z",
          endedAt: "2026-12-31T11:30:00.000Z",
        },
      ]),
    ).toBe(5400);
  });

  it("deteta sobreposição de sessões do mesmo mecânico", () => {
    expect(
      intervalsOverlap(
        {
          startedAt: "2026-12-31T10:00:00.000Z",
          endedAt: "2026-12-31T11:00:00.000Z",
        },
        {
          startedAt: "2026-12-31T10:30:00.000Z",
          endedAt: null,
        },
        new Date("2026-12-31T10:40:00.000Z"),
      ),
    ).toBe(true);
  });

  it("rejeita caminhos de fotografia inseguros", () => {
    expect(() => assertSafeStorageKey("../secret.jpg")).toThrow();
    expect(() =>
      assertSafeStorageKey("ws_abc/work-orders/id/foto.jpg"),
    ).not.toThrow();
  });
});
