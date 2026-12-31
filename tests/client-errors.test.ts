import { describe, expect, it } from "vitest";
import { clientErrorKind } from "@/lib/client-errors";

function named(name: string, message: string) {
  const error = new Error(message);
  error.name = name;
  return error;
}

describe("erros no browser", () => {
  it("reconhece um separador de uma versão anterior", () => {
    expect(clientErrorKind(named("ChunkLoadError", "x"))).toBe("chunk");
    expect(clientErrorKind(new Error("Failed to load chunk /_next/static/a.js"))).toBe("chunk");
    expect(clientErrorKind(named("UnrecognizedActionError", "x"))).toBe("action");
    expect(
      clientErrorKind(new Error('Server Action "40ab" was not found on the server.')),
    ).toBe("action");
  });

  it("separa falhas de ligação dos restantes erros", () => {
    expect(clientErrorKind(new TypeError("Failed to fetch"))).toBe("network");
    expect(clientErrorKind(new TypeError("x is undefined"))).toBe("other");
    expect(clientErrorKind(null)).toBe("other");
  });
});
