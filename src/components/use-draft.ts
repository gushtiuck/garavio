"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useUserScope } from "@/components/user-scope";
import {
  clearDraft,
  draftKey,
  readDraft,
  readFormValues,
  saveDraft,
  writeFormValues,
  type FormValues,
} from "@/lib/form-draft";

const SAVE_PAUSE_MS = 500;

/** Rascunho de um formulário simples: guarda o que está nos campos e repõe ao voltar. */
export function useFormDraft(
  formRef: React.RefObject<HTMLFormElement | null>,
  name: string | undefined,
  version: string,
) {
  const scope = useUserScope();
  const key = scope && name ? draftKey(scope, name) : null;
  const timer = useRef<number | null>(null);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    if (!key) return;
    // Depois da primeira pintura: o que o servidor escreveu fica por baixo.
    const first = window.setTimeout(() => {
      const values = readDraft<FormValues>(key, version);
      if (values && formRef.current && writeFormValues(formRef.current, values)) {
        setRestored(true);
      }
    }, 0);
    return () => {
      window.clearTimeout(first);
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [formRef, key, version]);

  const keep = useCallback(() => {
    if (!key) return;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (formRef.current) saveDraft(key, version, readFormValues(formRef.current));
    }, SAVE_PAUSE_MS);
  }, [formRef, key, version]);

  const forget = useCallback(() => {
    if (timer.current) window.clearTimeout(timer.current);
    if (key) clearDraft(key);
    setRestored(false);
  }, [key]);

  return { restored, keep, forget };
}

/** Rascunho de um formulário com estado próprio (serviços, linhas de orçamento). */
export function useStateDraft<T>(
  name: string,
  version: string,
  state: T,
  restore: (saved: T) => void,
) {
  const scope = useUserScope();
  const key = scope ? draftKey(scope, name) : null;
  const text = useMemo(() => JSON.stringify(state), [state]);
  const initial = useRef(text);
  const ready = useRef(false);
  const restoreRef = useRef(restore);
  const [restored, setRestored] = useState(false);

  useEffect(() => {
    restoreRef.current = restore;
  });

  useEffect(() => {
    if (!key) return;
    const first = window.setTimeout(() => {
      const saved = readDraft<T>(key, version);
      if (saved && JSON.stringify(saved) !== initial.current) {
        restoreRef.current(saved);
        setRestored(true);
      }
      ready.current = true;
    }, 0);
    return () => window.clearTimeout(first);
  }, [key, version]);

  useEffect(() => {
    if (!key || !ready.current || text === initial.current) return;
    const timer = window.setTimeout(() => saveDraft(key, version, JSON.parse(text)), SAVE_PAUSE_MS);
    return () => window.clearTimeout(timer);
  }, [key, text, version]);

  const forget = useCallback(() => {
    if (key) clearDraft(key);
    setRestored(false);
  }, [key]);

  return { restored, forget };
}
