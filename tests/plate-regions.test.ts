import { describe, expect, it } from "vitest";
import { findPlateRegions } from "@/lib/plate-regions";

const WIDTH = 400;
const HEIGHT = 300;

/** Carro escuro com uma chapa de 120x28 em (140, 180), inclinada `slope`. */
function picture(plate: [number, number, number], slope = 0) {
  const pixels = new Uint8Array(WIDTH * HEIGHT * 3).fill(40);
  for (let x = 140; x < 260; x += 1) {
    const top = 180 + Math.round((x - 200) * slope);
    for (let y = top; y < top + 28; y += 1) {
      const letter = x % 15 < 6 && y > top + 5 && y < top + 23;
      pixels.set(letter ? [20, 20, 20] : plate, (y * WIDTH + x) * 3);
    }
  }
  return pixels;
}

describe("zonas de matrícula", () => {
  it("encontra a chapa clara na fotografia", () => {
    const [region] = findPlateRegions(picture([235, 235, 230]), WIDTH, HEIGHT);
    expect(region).toMatchObject({
      left: 140,
      top: 180,
      width: 120,
      height: 28,
    });
    expect(Math.abs(region!.angle)).toBeLessThan(0.02);
  });

  it("encontra a chapa à sombra e mede a inclinação", () => {
    const [region] = findPlateRegions(
      picture([125, 125, 122], 0.1),
      WIDTH,
      HEIGHT,
    );
    expect(region!.angle).toBeCloseTo(0.1, 1);
  });

  it("ignora zonas com cor e fotografias sem chapa", () => {
    expect(findPlateRegions(picture([230, 60, 40]), WIDTH, HEIGHT)).toEqual([]);
    expect(
      findPlateRegions(new Uint8Array(WIDTH * HEIGHT * 3), WIDTH, HEIGHT),
    ).toEqual([]);
  });
});
