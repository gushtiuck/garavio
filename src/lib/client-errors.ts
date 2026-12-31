export type ClientErrorKind = "chunk" | "action" | "network" | "other";

/**
 * Distingue os erros de um separador aberto antes de uma atualização
 * ("chunk" e "action") de uma falha de ligação ou de um erro da aplicação.
 */
export function clientErrorKind(error: unknown): ClientErrorKind {
  const { name = "", message = "" } =
    error && typeof error === "object"
      ? (error as { name?: string; message?: string })
      : {};
  if (
    name === "ChunkLoadError" ||
    /failed to load chunk|loading (css )?chunk|dynamically imported module/i.test(message)
  ) {
    return "chunk";
  }
  if (
    name === "UnrecognizedActionError" ||
    /server action .*not found/i.test(message)
  ) {
    return "action";
  }
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return "network";
  }
  return "other";
}

const MESSAGES: Record<ClientErrorKind, string> = {
  chunk: "A aplicação foi atualizada. Recarregue a página para continuar.",
  action:
    "A aplicação foi atualizada e o pedido não foi guardado. Copie o que precisar, recarregue a página e tente de novo.",
  network:
    "Sem ligação ao servidor. Aguarde uns segundos, confirme se ficou guardado e tente de novo.",
  other: "Ocorreu um erro inesperado. Recarregue a página e tente de novo.",
};

export function clientErrorMessage(error: unknown) {
  return MESSAGES[clientErrorKind(error)];
}

const RELOAD_KEY = "garavio:ultima-recarga";
const RELOAD_INTERVAL_MS = 30_000;

/** Recarrega sozinho, mas nunca em ciclo se o erro continuar. */
export function reloadOnce() {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? 0);
    if (Date.now() - last < RELOAD_INTERVAL_MS) {
      return;
    }
    window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    return;
  }
  window.location.reload();
}
