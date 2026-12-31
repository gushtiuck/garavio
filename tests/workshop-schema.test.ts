import { describe, expect, it } from "vitest";
import {
  assertSafeSchemaName,
  schemaNameForWorkshop,
} from "@/lib/workshop-schema";

describe("schema da oficina", () => {
  it("gera um nome seguro a partir do UUID", () => {
    const schemaName = schemaNameForWorkshop(
      "550e8400-e29b-41d4-a716-446655440000",
    );
    expect(schemaName).toBe("ws_550e8400e29b41d4a716446655440000");
  });

  it("rejeita nomes de schema inseguros", () => {
    expect(() => assertSafeSchemaName("public")).toThrow();
    expect(() => assertSafeSchemaName("ws_abc;drop schema public")).toThrow();
  });
});
