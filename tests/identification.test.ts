import { describe, expect, it } from "vitest";
import {
  extractBrandFromText,
  extractPlateCandidates,
  extractVinCandidates,
  identificationCacheExpiry,
  identificationCacheKey,
  identificationPhotoRetentionUntil,
  isCacheFresh,
  rgbToApparentColor,
  suggestApparentColor,
} from "@/lib/identification";
import {
  UnavailableVehicleDataProvider,
  getVehicleDataProvider,
} from "@/modules/recognition/providers";

describe("identificação", () => {
  it("extrai matrículas portuguesas do texto de OCR", () => {
    const plates = extractPlateCandidates("Matricula AA-00-AA visivel");
    expect(plates.map((item) => item.normalized)).toContain("AA00AA");
    expect(plates[0]?.plate).toBe("AA-00-AA");
    expect(plates[0]?.coerced).toBe(false);
  });

  it("corrige confusões típicas de OCR sem inventar matrícula inválida", () => {
    const plates = extractPlateCandidates("AAOOAA");
    expect(plates.map((item) => item.normalized)).toContain("AA00AA");
    expect(plates.find((item) => item.normalized === "AA00AA")?.coerced).toBe(true);
    expect(extractPlateCandidates("XYZ")).toEqual([]);
  });

  it("extrai um VIN de 17 caracteres", () => {
    expect(extractVinCandidates("VIN WVWZZZ1JZXW000001 fim")).toContain(
      "WVWZZZ1JZXW000001",
    );
  });

  it("mantém a cache de identificação durante o prazo interno", () => {
    const key = identificationCacheKey("plate", "AA00AA");
    expect(key).toBe("plate:AA00AA");
    const expiry = identificationCacheExpiry(new Date("2026-12-31T12:00:00.000Z"));
    expect(expiry.toISOString()).toBe("2027-01-01T12:00:00.000Z");
    expect(isCacheFresh(expiry, new Date("2026-12-31T18:00:00.000Z"))).toBe(true);
    expect(isCacheFresh(expiry, new Date("2027-01-02T12:00:00.000Z"))).toBe(false);
  });

  it("não inventa dados técnicos quando não há fornecedor externo", async () => {
    const provider = getVehicleDataProvider();
    expect(provider).toBeInstanceOf(UnavailableVehicleDataProvider);
    expect(provider.isAvailable()).toBe(false);
    const plate = await provider.lookupByPlate("AA00AA");
    const vin = await provider.lookupByVIN("WVWZZZ1JZXW000001");
    expect(plate.status).toBe("indisponivel");
    expect(plate.fields).toEqual({});
    expect(vin.fields).toEqual({});
    expect(plate.message).toMatch(/fornecedor contratado/);
  });

  it("sugere a cor aparente a partir dos píxeis, sem inventar marca", () => {
    expect(rgbToApparentColor(20, 40, 180)).toBe("azul");
    const suggestion = suggestApparentColor(
      Array.from({ length: 20 }, () => ({ r: 18, g: 42, b: 190 })),
    );
    expect(suggestion?.value).toBe("azul");
    expect(suggestion?.source).toBe("ia_visual");
    expect(extractBrandFromText("MATRICULA AA-00-AA")).toBeNull();
    expect(extractBrandFromText("RENAULT CLIO")?.value).toBe("Renault");
  });

  it("calcula o prazo de retenção das fotografias não confirmadas", () => {
    const until = identificationPhotoRetentionUntil(
      90,
      new Date("2026-12-31T12:00:00.000Z"),
    );
    expect(until.toISOString()).toBe("2027-03-31T12:00:00.000Z");
  });
});
