export function eurosToCents(value: string) {
  const normalized = value.replace(",", ".").trim();
  const amount = Number.parseFloat(normalized);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error("Preço inválido.");
  }
  return Math.round(amount * 100);
}

export function formatEuros(cents: number) {
  return new Intl.NumberFormat("pt-PT", {
    style: "currency",
    currency: "EUR",
  }).format(cents / 100);
}
