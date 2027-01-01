"use client";

import { useRouter } from "next/navigation";
import { WORK_ORDER_STATUSES } from "@/lib/work-orders";

function folhasUrl(input: {
  billed: boolean;
  query?: string;
  status?: string;
}) {
  const params = new URLSearchParams();
  if (input.query?.trim()) params.set("q", input.query.trim());
  if (input.status) params.set("estado", input.status);
  if (input.billed) params.set("faturacao", "faturadas");
  const text = params.toString();
  return text ? `/folhas?${text}` : "/folhas";
}

/** Filtra a lista de folhas pelo estado da oficina. */
export function WorkOrderStatusFilter({
  status,
  billed,
  query,
}: {
  status?: string;
  billed: boolean;
  query?: string;
}) {
  const router = useRouter();

  return (
    <label className="text-sm">
      Estado
      <select
        className="field mt-1 min-w-44"
        value={status ?? ""}
        aria-label="Filtrar por estado"
        onChange={(event) => {
          router.replace(
            folhasUrl({
              billed,
              query,
              status: event.target.value || undefined,
            }),
            { scroll: false },
          );
        }}
      >
        <option value="">Todos os estados</option>
        {WORK_ORDER_STATUSES.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
    </label>
  );
}
