import {
  CAPTURE_MAX_BYTES,
  CAPTURE_MAX_PDF_PAGES,
  cleanText,
  emptyExtraction,
  hasAnyData,
  sanitizeExtraction,
  sniffMime,
  type CaptureExtraction,
} from "@/lib/capture";
import { claudeExtractionProvider, isAiConfigured } from "@/modules/capture/ai";
import { GeminiExtractionProvider, isGeminiKeySet } from "@/modules/capture/gemini";
import { getGeminiSettings, reserveGeminiRequest } from "@/modules/capture/gemini-settings";
import { extractLocally } from "@/modules/capture/local";
import {
  ExtractionError,
  type ExtractionFailure,
  type ExtractionProvider,
} from "@/modules/capture/provider";

export type CaptureFile = { bytes: Buffer; mimeType: string; pdfText: string };

export type ExtractionResult = {
  extraction: CaptureExtraction;
  provider: string | null;
  /** O que o operador precisa de saber quando a leitura falhou ou foi só local. */
  notice: string | null;
  /** Porque é que a IA não serviu, para a auditoria. */
  failure?: {
    provider: string;
    reason: ExtractionFailure;
    attempts: number;
    status: number | null;
  };
};

const MAX_WARNINGS = 5;

/** A Gemini manda se a oficina a ativou. Nunca se envia o mesmo documento a dois fornecedores. */
async function activeProvider(context: {
  workshopId: string;
  timezone: string;
}): Promise<ExtractionProvider | null> {
  if (isGeminiKeySet()) {
    const settings = await getGeminiSettings(context.workshopId, context.timezone);
    if (settings.enabled) {
      return new GeminiExtractionProvider({
        model: settings.model,
        timeoutMs: settings.timeoutSeconds * 1000,
        reserve: () => reserveGeminiRequest(context.workshopId, context.timezone),
      });
    }
  }
  return isAiConfigured() ? claudeExtractionProvider : null;
}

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
export async function extractCapture(
  file: CaptureFile,
  context: { workshopId: string; timezone: string },
): Promise<ExtractionResult> {
  let failure: ExtractionResult["failure"];
  let prefix = "";
  let active: ExtractionProvider | null = null;
  try {
    active = await activeProvider(context);
    if (active) {
      const { provider, raw, warnings } = await active.extract(file.bytes, file.mimeType);
      const extraction = sanitizeExtraction(raw);
      const shown = warnings
        .flatMap((warning) => cleanText(warning, 200) ?? [])
        .slice(0, MAX_WARNINGS);
      return {
        extraction,
        provider,
        notice: !hasAnyData(extraction)
          ? "Não se encontraram dados neste ficheiro. Preencha o que precisar."
          : shown.length > 0
            ? `A confirmar: ${shown.join(" ")}`
            : null,
      };
    }
  } catch (error) {
    const known = error instanceof ExtractionError ? error : new ExtractionError("erro");
    failure = {
      provider: active?.name ?? "ia",
      reason: known.reason,
      attempts: known.attempts,
      status: known.status,
    };
    prefix = `${known.message} Foi usada a leitura local. `;
    console.error("Captura inteligente: a IA falhou.", known === error ? failure : error);
  }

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
      failure,
    };
  } catch (error) {
    console.error("Captura inteligente: a leitura local falhou.", error);
    return {
      extraction: emptyExtraction(),
      provider: null,
      notice:
        "Não foi possível ler este ficheiro. O original ficou guardado: preencha o que precisar.",
      failure,
    };
  }
}
