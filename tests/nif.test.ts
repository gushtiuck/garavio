import { describe, expect, it } from "vitest";
import { isValidPortugueseNif } from "@/lib/nif";

describe("NIF", () => {
  it("aceita um NIF português válido", () => {
    expect(isValidPortugueseNif("123456789")).toBe(true);
  });

  it("rejeita um NIF inválido", () => {
    expect(isValidPortugueseNif("123456780")).toBe(false);
  });
});
