"use client";

import { useState } from "react";

/** Separadores de uma ficha. O primeiro é o de origem e não aparece no endereço. */
export function TabSheet<Id extends string>({
  label,
  prefix,
  tabs,
  initialTab,
  panels,
}: {
  label: string;
  /** Começo dos identificadores, para não se repetirem na página. */
  prefix: string;
  tabs: readonly { id: Id; label: string }[];
  initialTab: Id;
  panels: Partial<Record<Id, React.ReactNode>>;
}) {
  const [current, setCurrent] = useState(
    tabs.some((tab) => tab.id === initialTab) ? initialTab : tabs[0]?.id,
  );

  function selectTab(id: Id) {
    setCurrent(id);
    const url = new URL(window.location.href);
    if (id === tabs[0]?.id) url.searchParams.delete("tab");
    else url.searchParams.set("tab", id);
    window.history.replaceState(window.history.state, "", url);
  }

  return (
    <div className="space-y-4">
      <nav aria-label={label} role="tablist" className="flex flex-wrap gap-2">
        {tabs.map((tab) => {
          const selected = current === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`${prefix}-tab-${tab.id}`}
              aria-controls={`${prefix}-painel-${tab.id}`}
              aria-selected={selected}
              onClick={() => selectTab(tab.id)}
              className={`rounded-xl border px-3 py-2 text-sm font-medium ${
                selected
                  ? "border-transparent bg-[#CCFBF1] text-[#0D9488]"
                  : "border-slate-200 bg-white text-[#1F2937]"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </nav>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${prefix}-painel-${tab.id}`}
          aria-labelledby={`${prefix}-tab-${tab.id}`}
          hidden={current !== tab.id}
        >
          {panels[tab.id]}
        </div>
      ))}
    </div>
  );
}
