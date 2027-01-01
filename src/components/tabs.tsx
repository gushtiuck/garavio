import Link from "next/link";

export function tabClass(selected: boolean) {
  return `tab ${selected ? "tab-on" : "tab-off"}`;
}

/** Separadores em que cada um é um endereço. Para os que trocam na página, ver `TabSheet`. */
export function LinkTabs({
  label,
  tabs,
  current,
}: {
  label: string;
  tabs: readonly { id: string; label: string; href: string }[];
  current: string;
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {tabs.map((tab) => (
        <Link
          key={tab.id}
          href={tab.href}
          aria-current={current === tab.id ? "page" : undefined}
          className={tabClass(current === tab.id)}
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
