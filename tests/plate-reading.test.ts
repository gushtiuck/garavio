import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { findPlateRows, keepGlyphs } from "@/lib/plate-regions";
import { votePlates } from "@/lib/plate-votes";
import { LocalOcrRecognitionProvider } from "@/modules/recognition/ocr";

describe("votação das leituras", () => {
  it("fica com a matrícula em que as leituras concordam", () => {
    const [best] = votePlates(["AZ85NI", "TAZ85N", "AZ85NI", "AZ85NM"].map((text) => ({ text })));
    expect(best).toMatchObject({ plate: "AZ-85-NI" });
  });

  it("não inventa uma matrícula a trocar letras por números", () => {
    expect(votePlates([{ text: "EAZ85N", weight: 1.4 }, { text: "TAZSSN", weight: 1.4 }])).toEqual([]);
    expect(votePlates([{ text: "SEMNADA" }])).toEqual([]);
  });
});

describe("carateres da chapa", () => {
  it("encontra seis letras alinhadas e mede a inclinação", () => {
    const pixels = new Uint8Array(400 * 200).fill(120);
    for (let letter = 0; letter < 6; letter += 1) {
      for (let y = 0; y < 20; y += 1) {
        for (let x = 0; x < 6; x += 1) {
          pixels[(80 + letter * 2 + y) * 400 + 150 + letter * 16 + x] = 50;
        }
      }
    }
    const [row] = findPlateRows(pixels, 400, 200);
    expect(Math.tan(row!.angle)).toBeCloseTo(2 / 16, 2);
    expect(row!.left).toBeLessThan(150);
    expect(row!.left + row!.width).toBeGreaterThan(236);
    expect(findPlateRows(new Uint8Array(400 * 200).fill(120), 400, 200)).toEqual([]);
  });

  it("apaga a moldura e os parafusos", () => {
    const pixels = new Uint8Array(60 * 20).fill(230);
    for (let y = 0; y < 20; y += 1) pixels[y * 60] = 10;
    for (let y = 4; y < 16; y += 1) pixels[y * 60 + 30] = 10;
    pixels[10 * 60 + 45] = 10;
    const { pixels: clean, glyphs } = keepGlyphs(pixels, 60, 20);
    expect(glyphs).toBe(1);
    expect([clean[0], clean[10 * 60 + 30], clean[10 * 60 + 45]]).toEqual([255, 0, 255]);
  });
});

describe("fotografia de um carro", () => {
  const before = process.env.FILES_DIR;
  let dir = "";
  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "garavio-matricula-"));
    process.env.FILES_DIR = dir;
  });
  afterAll(async () => {
    if (before === undefined) delete process.env.FILES_DIR;
    else process.env.FILES_DIR = before;
    await rm(dir, { recursive: true, force: true });
  });

  /** Chapa de 150 px vista de lado, num carro escuro, com as proporções reais. */
  async function car(text: string, slope: number, paint = "#d8d8d4") {
    const word = await sharp(
      await sharp(
        Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="1400" height="260"><text x="60" y="190" font-size="170" font-weight="bold" font-family="Liberation Sans, Arial, sans-serif" fill="#181818">${text}</text></svg>`,
        ),
      )
        .png()
        .toBuffer(),
    )
      .trim()
      .resize(460, 84, { fit: "fill" })
      .png()
      .toBuffer();
    return sharp(
      Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="760" height="550"><rect width="760" height="550" fill="#3c4658"/><rect y="400" width="760" height="150" fill="#77736c"/><g transform="matrix(1 ${slope} 0 1 260 300)"><rect x="-4" y="-4" width="158" height="40" fill="#111"/><rect width="150" height="32" fill="${paint}"/><rect width="12" height="32" fill="#1a3fa0"/><image x="21" y="5" width="115" height="21" href="data:image/png;base64,${word.toString("base64")}"/></g></svg>`,
      ),
    )
      .blur(0.6)
      .jpeg({ quality: 75 })
      .toBuffer();
  }

  it.each([
    ["AH 69 KD", 0.15, "#d8d8d4"],
    ["58 VT 78", -0.12, "#d8d8d4"],
    ["12 AB 34", 0.1, "#6a6a68"],
  ])(
    "lê %s numa chapa em viés",
    async (text, slope, paint) => {
      const result = await new LocalOcrRecognitionProvider().recognize(
        await car(text, slope, paint),
        "image/jpeg",
      );
      expect(result.error).toBeNull();
      expect(result.plates[0]?.plate).toBe(text.replaceAll(" ", "-"));
    },
    60_000,
  );
});
