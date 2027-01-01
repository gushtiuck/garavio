import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { prepareLogo } from "@/lib/logo-image";

function image(width: number, height: number) {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 200, g: 0, b: 0, alpha: 0 },
    },
  });
}

describe("logotipo", () => {
  it("reduz uma imagem grande sem a deformar e mantém a transparência", async () => {
    const result = await prepareLogo(await image(3000, 1000).webp().toBuffer());
    if ("error" in result) throw new Error(result.error);
    const metadata = await sharp(result.png).metadata();
    expect(metadata).toMatchObject({
      format: "png",
      width: 800,
      height: 267,
      hasAlpha: true,
    });
  });

  it("não aumenta uma imagem pequena", async () => {
    const result = await prepareLogo(await image(120, 60).png().toBuffer());
    if ("error" in result) throw new Error(result.error);
    expect((await sharp(result.png).metadata()).width).toBe(120);
  });

  it("recusa o que não é uma imagem aceite, seja qual for o nome", async () => {
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>',
    );
    expect(await prepareLogo(svg)).toEqual({
      error: "O logotipo deve ser PNG, JPEG ou WebP.",
    });
    expect(await prepareLogo(Buffer.from("isto não é uma imagem"))).toEqual({
      error: "Não foi possível ler esta imagem. Use PNG, JPEG ou WebP.",
    });
    expect(await prepareLogo(Buffer.alloc(0))).toHaveProperty("error");
  });
});
