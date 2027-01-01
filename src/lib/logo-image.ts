import sharp from "sharp";

const MAX_BYTES = 8 * 1024 * 1024;
const FORMATS = new Set(["png", "jpeg", "webp"]);

/** Sem a margem vazia à volta, para o logotipo não sair minúsculo num documento. */
export function trimLogo(png: Buffer) {
  return sharp(png).trim().png().toBuffer();
}

/**
 * Lê o logotipo enviado e devolve-o em PNG, com um tamanho razoável e a
 * transparência intacta. O formato é visto no conteúdo, não no nome do ficheiro.
 */
export async function prepareLogo(
  bytes: Buffer,
): Promise<{ png: Buffer } | { error: string }> {
  if (bytes.length === 0) return { error: "Escolha a imagem do logotipo." };
  if (bytes.length > MAX_BYTES) {
    return { error: "O logotipo não pode ter mais de 8 MB." };
  }
  try {
    const image = sharp(bytes);
    const { format } = await image.metadata();
    if (!FORMATS.has(format)) {
      return { error: "O logotipo deve ser PNG, JPEG ou WebP." };
    }
    const png = await image
      .rotate()
      .resize({
        width: 800,
        height: 480,
        fit: "inside",
        withoutEnlargement: true,
      })
      .png()
      .toBuffer();
    return { png };
  } catch {
    return {
      error: "Não foi possível ler esta imagem. Use PNG, JPEG ou WebP.",
    };
  }
}
