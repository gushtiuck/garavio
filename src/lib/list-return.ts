const PREFIX = "garavio:lista:";

/** Guarda a lista tal como está (filtro, semana) para lá voltar depois do formulário. */
export function rememberListUrl(basePath: string, url: string) {
  try {
    window.sessionStorage.setItem(PREFIX + basePath, url);
  } catch {
    // Sem sessionStorage volta-se à lista sem filtro.
  }
}

export function listUrl(basePath: string) {
  try {
    const url = window.sessionStorage.getItem(PREFIX + basePath);
    if (url === basePath || url?.startsWith(`${basePath}?`)) {
      return url;
    }
  } catch {
    // Ver rememberListUrl.
  }
  return basePath;
}
