"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { rememberListUrl } from "@/lib/list-return";

const TYPING_PAUSE_MS = 300;

function buildUrl(
  basePath: string,
  query: string,
  params: Record<string, string | undefined>,
) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) search.set(key, value);
  }
  if (query.trim()) search.set("q", query.trim());
  const text = search.toString();
  return text ? `${basePath}?${text}` : basePath;
}

export function ListFilter({
  basePath,
  value = "",
  params = {},
  placeholder = "Filtrar por qualquer dado",
}: {
  basePath: string;
  value?: string;
  params?: Record<string, string | undefined>;
  placeholder?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [text, setText] = useState(value);
  const [requested, setRequested] = useState(value);
  const [shown, setShown] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentUrl = buildUrl(basePath, value, params);

  // O filtro mudou fora desta caixa (menu lateral, botão de retroceder).
  if (value !== shown && !pending) {
    setShown(value);
    if (value !== requested) {
      setRequested(value);
      setText(value);
    }
  }

  useEffect(() => {
    rememberListUrl(basePath, currentUrl);
  }, [basePath, currentUrl]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function apply(next: string) {
    if (timer.current) clearTimeout(timer.current);
    setRequested(next.trim());
    startTransition(() => {
      router.replace(buildUrl(basePath, next, params), { scroll: false });
    });
  }

  function change(next: string) {
    setText(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => apply(next), TYPING_PAUSE_MS);
  }

  return (
    <form
      role="search"
      className="mt-4 flex gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        apply(text);
      }}
    >
      <input
        type="text"
        name="q"
        value={text}
        onChange={(event) => change(event.target.value)}
        placeholder={placeholder}
        aria-label="Filtrar a lista"
        aria-busy={pending}
        autoComplete="off"
        className="w-full rounded-xl border border-slate-300 px-3 py-2.5"
      />
      {text ? (
        <button
          type="button"
          onClick={() => {
            setText("");
            apply("");
          }}
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm"
        >
          Limpar
        </button>
      ) : null}
    </form>
  );
}
