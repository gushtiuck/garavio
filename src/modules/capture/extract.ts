import {
  CAPTURE_MAX_BYTES,
  CAPTURE_MAX_PDF_PAGES,
  emptyExtraction,
  hasAnyData,
  sanitizeExtraction,
  sniffMime,
  type CaptureExtraction,
} from "@/lib/capture";
import { extractWithAi, isAiConfigured } from "@/modules/capture/ai";
import { extractLocally } from "@/modules/capture/local";

export type CaptureFile = { bytes: Buffer; mimeType: string; pdfText: string };

export type ExtractionResult = {
  extraction: CaptureExtraction;
  provider: string | null;
  /** O que o operador precisa de saber quando a leitura falhou ou foi só local. */
  notice: string | null;
};

/** Recusa o que não for imagem ou PDF pelo conteúdo, seja qual for o nome do ficheiro. */
export async function inspectCaptureFile(bytes: Buffer): Promise<CaptureFile> {
  if (bytes.length === 0) throw new Error("O ficheiro está vazio.");
  if (bytes.length > CAPTURE_MAX_BYTES) throw new Error("O ficheiro não pode passar de 8 MB.");
  const mimeType = sniffMime(bytes);
  if (!mimeType) throw new Error("Use uma fotografia JPEG, PNG ou WebP, ou um PDF.");

  if (mimeType === "application/pdf") {
    let pages: string[];
    try {
      const { extractText } = await import("unpdf");
      // O leitor de PDF fica com a memória que recebe: leva uma cópia.
      pages = (await extractText(new Uint8Array(bytes), { mergePages: false })).text;
    } catch {
      throw new Error("O PDF está protegido ou danificado.");
    }
    if (pages.length > CAPTURE_MAX_PDF_PAGES) {
      throw new Error(`O PDF não pode ter mais de ${CAPTURE_MAX_PDF_PAGES} páginas.`);
    }
    return { bytes, mimeType, pdfText: pages.join("\n") };
  }

  try {
    const sharp = (await import("sharp")).default;
    // Descodifica mesmo a imagem: um cabeçalho certo não chega.
    await sharp(bytes, { limitInputPixels: 60_000_000 }).resize(8, 8).toBuffer();
  } catch {
    throw new Error("A fotografia está danificada ou é grande de mais.");
  }
  return { bytes, mimeType, pdfText: "" };
}

/** Nunca falha: sem leitura, devolve um rascunho vazio e o motivo. */
export async function extractCapture(file: CaptureFile): Promise<ExtractionResult> {
  let aiFailed = false;
  if (isAiConfigured()) {
    try {
      const { provider, raw } = await extractWithAi(file.bytes, file.mimeType);
      const extraction = sanitizeExtraction(raw);
      return {
        extraction,
        provider,
        notice: hasAnyData(extraction)
          ? null
          : "Não se encontraram dados neste ficheiro. Preencha o que precisar.",
      };
    } catch (error) {
      aiFailed = true;
      console.error("Captura inteligente: a IA falhou.", error);
    }
  }

  const prefix = aiFailed ? "A leitura por IA falhou e foi usada a leitura local. " : "";
  try {
    const { provider, raw } = await extractLocally(file.bytes, file.mimeType, file.pdfText);
    const extraction = sanitizeExtraction(raw);
    const plateOnly =
      extraction.documentType === "matricula" &&
      Boolean(extraction.vehicle.plate.value) &&
      !extraction.vehicle.brand.value;
    return {
      extraction,
      provider,
      notice: hasAnyData(extraction)
        ? `${prefix}${
            plateOnly
              ? "Da fotografia leu-se só a matrícula. Se a viatura já tiver ficha, o resto vem dela; se não, escreva a marca e o modelo."
              : ""
          }`.trim() || null
        : `${prefix}Não foi possível ler dados neste ficheiro. O original ficou guardado: preencha o que precisar.`,
    };
  } catch (error) {
    console.error("Captura inteligente: a leitura local falhou.", error);
    return {
      extraction: emptyExtraction(),
      provider: null,
      notice:
        "Não foi possível ler este ficheiro. O original ficou guardado: preencha o que precisar.",
    };
  }
}
