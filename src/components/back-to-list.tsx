"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { listUrl } from "@/lib/list-return";

export function BackToList({
  href,
  label = "Voltar à lista",
  onLeave,
}: {
  href: string;
  label?: string;
  onLeave?: () => void;
}) {
  const router = useRouter();
  return (
    <Link
      href={href}
      onClick={(event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey) return;
        event.preventDefault();
        onLeave?.();
        router.push(listUrl(href));
      }}
      className="btn btn-secondary shrink-0"
    >
      {label}
    </Link>
  );
}
