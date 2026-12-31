import {
  extractBrandFromText,
  suggestApparentColor,
  type VisualSuggestions,
} from "@/lib/identification";

export async function analyzeVehiclePhoto(
  image: Buffer,
  ocrText: string | null,
): Promise<VisualSuggestions> {
  try {
    const sharp = (await import("sharp")).default;
    const { data, info } = await sharp(image)
      .rotate()
      .resize(96, 96, { fit: "cover" })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const pixels: Array<{ r: number; g: number; b: number }> = [];
    const width = info.width;
    const height = info.height;
    const marginX = Math.round(width * 0.18);
    const marginY = Math.round(height * 0.18);
    for (let y = marginY; y < height - marginY; y += 1) {
      for (let x = marginX; x < width - marginX; x += 1) {
        const index = (y * width + x) * 3;
        pixels.push({
          r: data[index] ?? 0,
          g: data[index + 1] ?? 0,
          b: data[index + 2] ?? 0,
        });
      }
    }

    return {
      provider: "analise-visual-local",
      available: true,
      error: null,
      color: suggestApparentColor(pixels),
      brand: ocrText ? extractBrandFromText(ocrText) : null,
      model: null,
      vehicleType: null,
    };
  } catch (error) {
    return {
      provider: "analise-visual-local",
      available: false,
      error:
        error instanceof Error
          ? error.message
          : "A análise visual local não conseguiu ler a fotografia.",
      color: null,
      brand: ocrText ? extractBrandFromText(ocrText) : null,
      model: null,
      vehicleType: null,
    };
  }
}
