"use client";

import { useId, useState } from "react";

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
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const shown = open && options.length > 0;
  const current = Math.min(active, options.length - 1);

  function choose(key: string) {
    setOpen(false);
    setActive(0);
    onSelect(key);
  }

  return (
    <div className="relative">
      <label
        htmlFor={id}
        className={hideLabel ? "sr-only" : "block text-sm font-medium text-slate-700"}
      >
        {label}
      </label>
      <input
        id={id}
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
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
        className="mt-1 min-h-12 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
      />
      {shown ? (
        <ul
          id={`${id}-lista`}
          role="listbox"
          aria-label={label}
          className="absolute inset-x-0 top-full z-20 mt-1 max-h-80 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-1 shadow-lg"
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
                index === current ? "bg-[#CCFBF1]" : ""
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
