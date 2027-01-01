const PREFIX = "garavio:rascunho:";
const MAX_AGE_MS = 3 * 24 * 60 * 60 * 1000;

export type DraftScope = { workshopId: string; userId: string };

/** Um rascunho é só desta oficina e deste utilizador, mesmo no mesmo computador. */
export function draftKey(scope: DraftScope, form: string) {
  return `${PREFIX}${scope.workshopId}:${scope.userId}:${form}`;
}

/** Resumo curto da ficha: se ela mudar no servidor, o rascunho antigo não serve. */
export function draftVersion(record: unknown) {
  const text = JSON.stringify(record) ?? "";
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) {
    hash = ((hash * 33) ^ text.charCodeAt(index)) >>> 0;
  }
  return hash.toString(36);
}

export function saveDraft(key: string, version: string, data: unknown, now = Date.now()) {
  try {
    window.localStorage.setItem(key, JSON.stringify({ version, savedAt: now, data }));
  } catch {
    // Sem espaço ou sem armazenamento, trabalha-se sem rascunho.
  }
}

export function readDraft<T>(key: string, version: string, now = Date.now()): T | null {
  try {
    const stored = JSON.parse(window.localStorage.getItem(key) ?? "null") as {
      version: string;
      savedAt: number;
      data: T;
    } | null;
    if (!stored) return null;
    if (stored.version !== version || now - stored.savedAt > MAX_AGE_MS) {
      window.localStorage.removeItem(key);
      return null;
    }
    return stored.data;
  } catch {
    return null;
  }
}

export function clearDraft(key: string) {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ver saveDraft.
  }
}

/** Ao sair, não ficam dados de clientes guardados no computador. */
export function clearAllDrafts() {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(PREFIX)) window.localStorage.removeItem(key);
    }
  } catch {
    // Ver saveDraft.
  }
}

export type FormValues = Record<string, string[]>;

type FormControl = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** Segredos, ficheiros e campos escondidos nunca entram no rascunho. */
function draftControls(form: HTMLFormElement) {
  return ([...form.elements] as FormControl[]).filter(
    (element) =>
      element.name &&
      !element.closest("[data-sem-rascunho]") &&
      (element.tagName !== "INPUT" || !["password", "file", "hidden", "submit", "button"].includes(element.type)) &&
      ["INPUT", "SELECT", "TEXTAREA"].includes(element.tagName),
  );
}

function isToggle(element: FormControl): element is HTMLInputElement {
  return element.type === "checkbox" || element.type === "radio";
}

export function readFormValues(form: HTMLFormElement): FormValues {
  const values: FormValues = {};
  for (const element of draftControls(form)) {
    (values[element.name] ??= []).push(
      isToggle(element) ? (element.checked ? "1" : "") : element.value,
    );
  }
  return values;
}

/** Repõe os valores como se fossem escritos, para os campos controlados também mudarem. */
export function writeFormValues(form: HTMLFormElement, values: FormValues) {
  const used: Record<string, number> = {};
  let changed = false;
  for (const element of draftControls(form)) {
    const index = used[element.name] ?? 0;
    used[element.name] = index + 1;
    const value = values[element.name]?.[index];
    if (value === undefined) continue;
    if (isToggle(element)) {
      if (element.checked !== (value === "1")) {
        element.click();
        changed = true;
      }
      continue;
    }
    if (element.value === value) continue;
    const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), "value")?.set;
    setter?.call(element, value);
    element.dispatchEvent(new Event(element.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
    changed = true;
  }
  return changed;
}
