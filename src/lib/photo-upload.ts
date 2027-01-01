import { clientErrorMessage } from "@/lib/client-errors";

export const PHOTO_ACCEPT = "image/jpeg,image/png,image/webp";

/** Acima disto a fotografia é reduzida. O servidor recusa mais de 8 MB. */
const SHRINK_ABOVE_BYTES = 4 * 1024 * 1024;
const MAX_SIDE = 3000;

export function needsShrinking(file: { size: number; type: string }) {
  return (
    file.size > SHRINK_ABOVE_BYTES ||
    !PHOTO_ACCEPT.split(",").includes(file.type)
  );
}

export function fitWithin(width: number, height: number, maxSide = MAX_SIDE) {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return {
    width: Math.round(width * scale),
    height: Math.round(height * scale),
  };
}

/** As câmaras dos telemóveis passam facilmente o limite do servidor. */
export async function shrinkPhoto(file: File) {
  if (!needsShrinking(file)) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const size = fitWithin(bitmap.width, bitmap.height);
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, size.width, size.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.85),
    );
    return blob
      ? new File([blob], "fotografia.jpg", { type: "image/jpeg" })
      : file;
  } catch {
    // Formato que o browser não abre: o servidor explica o motivo da recusa.
    return file;
  }
}

/** Envia um formulário com o campo "photo", reduzindo-a se for preciso. */
export async function uploadPhotoForm(
  url: string,
  form: HTMLFormElement,
  fallbackError: string,
): Promise<{ id: string; error?: undefined } | { error: string }> {
  const formData = new FormData(form);
  try {
    const photo = formData.get("photo");
    if (photo instanceof File && photo.size > 0) {
      formData.set("photo", await shrinkPhoto(photo));
    }
    const response = await fetch(url, { method: "POST", body: formData });
    const payload = (await response.json().catch(() => ({}))) as {
      id?: string;
      error?: string;
    };
    if (!response.ok || !payload.id) {
      return { error: payload.error ?? fallbackError };
    }
    return { id: payload.id };
  } catch (error) {
    console.error(error);
    return { error: clientErrorMessage(error) };
  }
}
