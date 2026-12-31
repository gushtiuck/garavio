import { describe, expect, it } from "vitest";
import { formatPlate, isValidPortuguesePlate, normalizePlate } from "@/lib/plate";

describe("matrícula", () => {
  it("normaliza e formata matrículas portuguesas", () => {
    expect(normalizePlate("aa-00-aa")).toBe("AA00AA");
    expect(formatPlate("AA00AA")).toBe("AA-00-AA");
    expect(isValidPortuguesePlate("12-AB-34")).toBe(true);
  });

  it("rejeita matrículas inválidas", () => {
    expect(isValidPortuguesePlate("ABC")).toBe(false);
  });
});
