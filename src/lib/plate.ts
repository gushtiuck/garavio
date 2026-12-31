const PLATE_PATTERNS = [
  /^[A-Z]{2}\d{2}[A-Z]{2}$/,
  /^[A-Z]{2}\d{4}$/,
  /^\d{4}[A-Z]{2}$/,
  /^\d{2}[A-Z]{2}\d{2}$/,
];

export function normalizePlate(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export function isValidPortuguesePlate(value: string) {
  const normalized = normalizePlate(value);
  return PLATE_PATTERNS.some((pattern) => pattern.test(normalized));
}

export function formatPlate(value: string) {
  const normalized = normalizePlate(value);
  if (/^[A-Z]{2}\d{2}[A-Z]{2}$/.test(normalized)) {
    return `${normalized.slice(0, 2)}-${normalized.slice(2, 4)}-${normalized.slice(4)}`;
  }
  if (/^[A-Z]{2}\d{4}$/.test(normalized)) {
    return `${normalized.slice(0, 2)}-${normalized.slice(2, 4)}-${normalized.slice(4)}`;
  }
  if (/^\d{4}[A-Z]{2}$/.test(normalized)) {
    return `${normalized.slice(0, 2)}-${normalized.slice(2, 4)}-${normalized.slice(4)}`;
  }
  if (/^\d{2}[A-Z]{2}\d{2}$/.test(normalized)) {
    return `${normalized.slice(0, 2)}-${normalized.slice(2, 4)}-${normalized.slice(4)}`;
  }
  return normalized;
}

export function normalizeVin(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}
