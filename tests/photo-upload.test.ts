import { describe, expect, it } from "vitest";
import { fitWithin, needsShrinking } from "@/lib/photo-upload";

describe("envio de fotografias", () => {
  it("só reduz fotografias grandes ou em formatos que o servidor recusa", () => {
    expect(needsShrinking({ size: 1_000_000, type: "image/jpeg" })).toBe(false);
    expect(needsShrinking({ size: 9_000_000, type: "image/jpeg" })).toBe(true);
    expect(needsShrinking({ size: 1_000_000, type: "image/heic" })).toBe(true);
  });

  it("mantém a proporção e nunca aumenta a fotografia", () => {
    expect(fitWithin(8000, 6000)).toEqual({ width: 3000, height: 2250 });
    expect(fitWithin(6000, 8000)).toEqual({ width: 2250, height: 3000 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });
});
