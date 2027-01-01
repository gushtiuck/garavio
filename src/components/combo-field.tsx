"use client";

import { useState } from "react";
import { SearchBox } from "@/components/search-box";
import { matchesQuery } from "@/lib/reception";

/** O mesmo, para formulários que não precisam de saber o que foi escolhido. */
export function ComboSelect({
  defaultValue,
  ...props
}: Omit<React.ComponentProps<typeof ComboField>, "value" | "onChange"> & {
  defaultValue?: string | null;
}) {
  const [value, setValue] = useState(defaultValue ?? "");
  return <ComboField {...props} value={value} onChange={setValue} />;
}

export type ComboOption = { id: string; title: string; detail?: string };

const MAX_OPTIONS = 8;

/** Escolher um registo a escrever parte dele, em vez de percorrer uma lista comprida. */
export function ComboField({
  label,
  name,
  options,
  value,
  onChange,
  required = false,
  placeholder = "Escreva para procurar",
}: {
  label: string;
  name: string;
  options: ComboOption[];
  value: string;
  onChange: (id: string) => void;
  required?: boolean;
  placeholder?: string;
}) {
  const [query, setQuery] = useState<string | null>(null);
  const selected = options.find((item) => item.id === value);
  const text = query ?? (selected ? selected.title : "");
  const found = (
    query?.trim()
      ? options.filter((item) => matchesQuery(query, [item.title, item.detail ?? null]))
      : options
  ).slice(0, MAX_OPTIONS);

  return (
    <div data-sem-rascunho>
      <SearchBox
        label={required ? `${label} *` : label}
        placeholder={placeholder}
        value={text}
        required={required && !selected}
        invalidText={required && !selected ? "Escolha uma opção da lista." : ""}
        options={found.map((item) => ({ key: item.id, title: item.title, detail: item.detail }))}
        onValue={(next) => {
          setQuery(next);
          // Mudar o texto desfaz a escolha: nunca se grava um registo diferente do que se lê.
          if (value) onChange("");
        }}
        onSelect={(id) => {
          setQuery(null);
          onChange(id);
        }}
      />
      <input type="hidden" name={name} value={value} />
      {selected?.detail ? <p className="mt-1 text-sm text-slate-600">{selected.detail}</p> : null}
    </div>
  );
}
