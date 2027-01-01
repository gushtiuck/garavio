"use client";

import Link from "next/link";

const TABS = [
  { id: "oficina", label: "Oficina" },
  { id: "capacidade", label: "Capacidade & Horários" },
  { id: "feriados", label: "Feriados & Encerramentos" },
  { id: "interconexao", label: "Interconexão & Integrações" },
] as const;

export function SettingsTabs({ current }: { current: string }) {
  return (
    <div className="flex flex-wrap gap-2">
      {TABS.map((tab) => (
        <Link
          key={tab.id}
          href={`/definicoes?tab=${tab.id}`}
          className={`rounded-xl px-3 py-2 text-sm font-medium ${
            current === tab.id
              ? "bg-[#CCFBF1] text-[#0D9488]"
              : "border border-slate-200 bg-white text-[#1F2937]"
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </div>
  );
}
