"use client";

import { useState } from "react";
import type { VehicleTabId } from "@/lib/vehicle-tabs";

export function VehicleSheet({
  tabs,
  initialTab,
  panels,
}: {
  tabs: readonly { id: VehicleTabId; label: string }[];
  initialTab: VehicleTabId;
  panels: Partial<Record<VehicleTabId, React.ReactNode>>;
}) {
  const [current, setCurrent] = useState(
    tabs.some((tab) => tab.id === initialTab) ? initialTab : (tabs[0]?.id ?? "dados"),
  );

  function selectTab(id: VehicleTabId) {
    setCurrent(id);
    const url = new URL(window.location.href);
    if (id === "dados") url.searchParams.delete("tab");
    else url.searchParams.set("tab", id);
    window.history.replaceState(window.history.state, "", url);
  }

  return (
    <div className="space-y-4">
      <nav
        aria-label="Ficha do veículo"
        role="tablist"
        className="flex flex-wrap gap-2"
      >
        {tabs.map((tab) => {
          const selected = current === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`veiculo-tab-${tab.id}`}
              aria-controls={`veiculo-painel-${tab.id}`}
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
          id={`veiculo-painel-${tab.id}`}
          aria-labelledby={`veiculo-tab-${tab.id}`}
          hidden={current !== tab.id}
        >
          {panels[tab.id]}
        </div>
      ))}
    </div>
  );
}
