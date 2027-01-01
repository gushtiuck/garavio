import Link from "next/link";

export function SettingsTabs({
  tabs,
  current,
}: {
  tabs: readonly { id: string; label: string }[];
  current: string;
}) {
  return (
    <nav aria-label="Definições" className="flex flex-wrap gap-2">
      {tabs.map((tab) => (
        <Link
          key={tab.id}
          href={`/definicoes?tab=${tab.id}`}
          aria-current={current === tab.id ? "page" : undefined}
          className={`rounded-xl border px-3 py-2 text-sm font-medium ${
            current === tab.id
              ? "border-transparent bg-[#CCFBF1] text-[#0D9488]"
              : "border-slate-200 bg-white text-[#1F2937]"
          }`}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
