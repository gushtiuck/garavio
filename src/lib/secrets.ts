export function maskConfiguredSecret(value: string | undefined | null) {
  return value?.trim() ? "definido" : "não definido";
}

export function maskTokenPrefix(prefix: string | null | undefined) {
  return prefix ? `${prefix}…` : "—";
}
