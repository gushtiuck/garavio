export function normalizeNif(value: string) {
  return value.replace(/\D/g, "");
}

export function isValidPortugueseNif(value: string) {
  const nif = normalizeNif(value);
  if (!/^\d{9}$/.test(nif)) {
    return false;
  }

  const digits = nif.split("").map(Number);
  const sum = digits
    .slice(0, 8)
    .reduce((total, digit, index) => total + digit * (9 - index), 0);
  const mod = sum % 11;
  const expected = mod < 2 ? 0 : 11 - mod;
  return digits[8] === expected;
}
