"use client";

import { X } from "lucide-react";
import { useState } from "react";
import { SearchBox } from "@/components/search-box";
import { matchCatalogService } from "@/lib/capture-lines";
import { matchesQuery, plainText, type ReceptionService } from "@/lib/reception";

export type PickerService = { id: string; code: string; name: string; detail?: string };

/** Escrever, escolher e repetir. Vários serviços de uma vez separam-se com vírgulas. */
export function ServicePicker({
  label = "Serviços",
  catalog,
  value,
  allowFree = false,
  onChange,
}: {
  label?: string;
  catalog: PickerService[];
  value: ReceptionService[];
  /** Aceitar trabalho que não está no catálogo. */
  allowFree?: boolean;
  onChange: (services: ReceptionService[]) => void;
}) {
  const [query, setQuery] = useState("");
  const chosen = new Set(value.map((item) => item.serviceId));
  const text = query.trim();
  const available = catalog.filter((item) => !chosen.has(item.id));
  const found = available.filter(
    (item) => !text || matchesQuery(text, [item.name, item.code]),
  );
  // "troca óleo" também encontra "Mudança de óleo".
  const similar = text ? matchCatalogService(text, available) : null;
  const ranked = similar
    ? [
        ...available.filter((item) => item.id === similar.serviceId),
        ...found.filter((item) => item.id !== similar.serviceId),
      ]
    : found;
  const exact = catalog.some((item) => plainText(item.name) === plainText(text));

  const fromCatalog = (item: PickerService): ReceptionService => ({
    serviceId: item.id,
    description: item.name,
    quantity: 1,
    unitPrice: null,
  });
  const free = (description: string): ReceptionService => ({
    serviceId: null,
    description,
    quantity: 1,
    unitPrice: null,
  });

  function add(key: string) {
    const service = catalog.find((item) => item.id === key);
    onChange([...value, service ? fromCatalog(service) : free(text)]);
    setQuery("");
  }

  function addMany() {
    const parts = text.split(/[,;]+/).map((part) => part.trim()).filter(Boolean);
    if (parts.length < 2) return false;
    const next = [...value];
    const left: string[] = [];
    for (const part of parts) {
      const match = matchCatalogService(part, catalog);
      const byName = catalog.filter((item) => matchesQuery(part, [item.name, item.code]));
      const service = match?.certain
        ? catalog.find((item) => item.id === match.serviceId)
        : byName.length === 1
          ? byName[0]
          : undefined;
      if (service) {
        if (!next.some((item) => item.serviceId === service.id)) next.push(fromCatalog(service));
      } else if (allowFree && byName.length === 0 && !match) {
        next.push(free(part));
      } else {
        // Ambíguo: fica na caixa para se escolher da lista.
        left.push(part);
      }
    }
    onChange(next);
    setQuery(left.join(", "));
    return true;
  }

  return (
    <div>
      <span aria-hidden className="block text-sm font-medium text-slate-700">
        {label}
      </span>
      {value.length > 0 ? (
        <ul className="mb-2 mt-1 flex flex-wrap gap-2">
          {value.map((item, index) => (
            <li
              key={`${item.serviceId ?? item.description}-${index}`}
              className="inline-flex items-center gap-1 rounded-xl bg-[#CCFBF1] py-1 pl-3 pr-1 text-sm font-medium text-[#1F2937]"
            >
              {item.quantity !== 1 ? `${item.quantity.toLocaleString("pt-PT")} × ` : ""}
              {item.description}
              <button
                type="button"
                aria-label={`Retirar ${item.description}`}
                onClick={() => onChange(value.filter((_, position) => position !== index))}
                className="rounded-lg p-2 hover:bg-white/60"
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <SearchBox
        label={label}
        hideLabel
        placeholder="Escreva para procurar, por exemplo: óleo, travões"
        value={query}
        onValue={setQuery}
        onSelect={add}
        onEnter={addMany}
        options={[
          ...ranked.slice(0, 8).map((item) => ({
            key: item.id,
            title: item.name,
            detail: item.detail,
          })),
          ...(allowFree && text && !exact && !text.includes(",")
            ? [{ key: "livre", title: `Acrescentar «${text}»`, detail: "Fora do catálogo, sem preço" }]
            : []),
        ]}
      />
    </div>
  );
}
