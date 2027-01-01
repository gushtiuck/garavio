"use client";

import { useEffect, useId, useRef, useState } from "react";

export type SearchOption = {
  key: string;
  title: string;
  detail?: string;
};

/** Caixa de texto com sugestões, para usar com o rato, o dedo ou o teclado. */
export function SearchBox({
  label,
  hideLabel = false,
  placeholder,
  value,
  options,
  autoFocus,
  onValue,
  onSelect,
  onEnter,
  required,
  invalidText = "",
}: {
  label: string;
  hideLabel?: boolean;
  placeholder?: string;
  value: string;
  options: SearchOption[];
  autoFocus?: boolean;
  onValue: (value: string) => void;
  onSelect: (key: string) => void;
  /** Enter sem sugestão escolhida; devolve true se tratou do texto. */
  onEnter?: () => boolean;
  required?: boolean;
  /** Motivo por que o formulário ainda não pode seguir; vazio se está bem. */
  invalidText?: string;
}) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const shown = open && options.length > 0;
  const current = Math.min(active, options.length - 1);

  useEffect(() => {
    inputRef.current?.setCustomValidity(invalidText);
  }, [invalidText]);

  function choose(key: string) {
    setOpen(false);
    setActive(0);
    onSelect(key);
  }

  return (
    <div className="relative">
      <label
        htmlFor={id}
        className={hideLabel ? "sr-only" : "label"}
      >
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        required={required}
        role="combobox"
        aria-expanded={shown}
        aria-controls={`${id}-lista`}
        aria-autocomplete="list"
        aria-activedescendant={shown ? `${id}-${current}` : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        placeholder={placeholder}
        value={value}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(event) => {
          onValue(event.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={(event) => {
          // Ctrl+Enter envia o formulário; não escolhe uma sugestão.
          if (event.ctrlKey || event.metaKey) return;
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            if (options.length === 0) return;
            event.preventDefault();
            setOpen(true);
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActive((current + step + options.length) % options.length);
          } else if (event.key === "Enter") {
            // Enter escolhe; nunca envia o formulário a meio.
            event.preventDefault();
            if (onEnter?.()) {
              setOpen(false);
              return;
            }
            if (shown) choose(options[current].key);
          } else if (event.key === "Escape" && shown) {
            // Fecha só a lista, não a gaveta onde ela está.
            event.preventDefault();
            setOpen(false);
          }
        }}
        className="field mt-1 min-h-12"
      />
      {shown ? (
        <ul
          id={`${id}-lista`}
          role="listbox"
          aria-label={label}
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-xl border border-line bg-white p-1 shadow-md"
        >
          {options.map((option, index) => (
            <li
              key={option.key}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === current}
              // mousedown, para a caixa não perder o foco antes do clique.
              onMouseDown={(event) => {
                event.preventDefault();
                choose(option.key);
              }}
              onMouseEnter={() => setActive(index)}
              className={`cursor-pointer rounded-xl px-3 py-2.5 text-sm ${
                index === current ? "bg-brand-mint" : ""
              }`}
            >
              <span className="font-semibold">{option.title}</span>
              {option.detail ? (
                <span className="block text-slate-600">{option.detail}</span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
