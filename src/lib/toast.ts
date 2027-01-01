export type ToastTone = "success" | "error" | "info";
export type Toast = { id: number; tone: ToastTone; text: string };

const DURATION_MS: Record<ToastTone, number> = { success: 4_000, info: 5_000, error: 8_000 };
const MAX_TOASTS = 3;

let toasts: readonly Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function emit(next: readonly Toast[]) {
  toasts = next;
  for (const listener of listeners) listener();
}

export function subscribeToasts(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function currentToasts() {
  return toasts;
}

const NO_TOASTS: readonly Toast[] = [];
export function serverToasts() {
  return NO_TOASTS;
}

export function dismissToast(id: number) {
  if (toasts.some((item) => item.id === id)) emit(toasts.filter((item) => item.id !== id));
}

/** Confirmação rápida ou erro recuperável. Vive fora dos ecrãs: sobrevive à navegação. */
export function notify(text: string, tone: ToastTone = "success") {
  const id = nextId++;
  // A mesma mensagem repetida não se acumula.
  const others = toasts.filter((item) => item.text !== text || item.tone !== tone);
  emit([...others, { id, tone, text }].slice(-MAX_TOASTS));
  setTimeout(() => dismissToast(id), DURATION_MS[tone]);
  return id;
}
