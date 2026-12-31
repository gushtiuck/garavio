"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { listUrl } from "@/lib/list-return";

export function BackToList({
  href,
  label = "Voltar à lista",
}: {
  href: string;
  label?: string;
}) {
  const router = useRouter();
  return (
    <Link
      href={href}
      onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        router.push(listUrl(href));
      }}
      className="shrink-0 rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700"
    >
      {label}
    </Link>
  );
}
