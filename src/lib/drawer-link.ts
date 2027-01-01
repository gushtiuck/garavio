/** Endereço da lista com a gaveta de um registo aberta, sem perder o filtro. */
export function drawerHref(listPath: string, id: string, query?: string) {
  const search = new URLSearchParams();
  if (query?.trim()) search.set("q", query.trim());
  search.set("ver", id);
  return `${listPath}?${search}`;
}

/** Registo pedido em `?ver=`; um endereço estragado abre só a lista. */
export function drawerId(value: string | undefined) {
  return value && /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) ? value : null;
}
