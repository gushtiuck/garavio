import Link from "next/link";
import {
  INTEGRATION_SUBTABS,
  type IntegrationSubtabId,
} from "@/lib/integration-tabs";

export function IntegrationSubtabs({
  current,
  basePath,
}: {
  current: IntegrationSubtabId;
  basePath: string;
}) {
  return (
    <nav aria-label="Interligações" className="flex flex-wrap gap-2">
      {INTEGRATION_SUBTABS.map((tab) => {
        const href = basePath.includes("?")
          ? `${basePath}&sub=${tab.id}`
          : `${basePath}?sub=${tab.id}`;
        return (
          <Link
            key={tab.id}
            href={href}
            aria-current={current === tab.id ? "page" : undefined}
            className={`rounded-xl border px-3 py-2 text-sm font-medium ${
              current === tab.id
                ? "border-transparent bg-[#CCFBF1] text-[#0D9488]"
                : "border-slate-200 bg-white text-[#1F2937]"
            }`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
