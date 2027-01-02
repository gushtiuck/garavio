"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useConfirm } from "@/components/confirm-dialog";
import { runAction } from "@/components/action-runner";
import { convertWorkOrderToInvoiceAction } from "@/modules/billing/actions";
import { notify } from "@/lib/toast";

export function WorkOrderRowActions({
  id,
  number,
  canConvert,
  canReceive = false,
  canAppoint = false,
  vehicleId,
}: {
  id: string;
  number: string;
  canConvert: boolean;
  canReceive?: boolean;
  canAppoint?: boolean;
  vehicleId?: string;
}) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [pending, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);

  async function convert() {
    if (busy) return;
    const accepted = await confirm({
      title: "Converter em fatura",
      question: `A folha ${number} vai seguir para faturação.`,
      confirmLabel: "Converter",
    });
    if (!accepted) return;
    setBusy(true);
    const formData = new FormData();
    formData.set("workOrderId", id);
    const result = await runAction(convertWorkOrderToInvoiceAction, formData);
    setBusy(false);
    if (result?.error) {
      notify(result.error, "error");
      startTransition(() => router.refresh());
      return;
    }
    if (result?.cancelled) return;
    notify(result?.message ?? "Pedido de faturação enviado.");
    startTransition(() => router.refresh());
  }

  return (
    <div className="relative z-10 flex flex-wrap items-center justify-end gap-2">
      {dialog}
      <a
        href={`/api/folhas/${id}/pdf?abrir=1`}
        target="_blank"
        rel="noopener"
        className="btn-card btn-card-action"
        aria-label={`Imprimir ${number}`}
      >
        Imprimir
      </a>
      {canReceive ? (
        <a
          href={vehicleId ? `/rececao?viatura=${vehicleId}` : "/rececao"}
          className="btn-card btn-card-action"
        >
          Receber
        </a>
      ) : null}
      {canAppoint ? (
        <a href={`/marcacoes/nova?folha=${id}`} className="btn-card btn-card-action">
          Criar marcação
        </a>
      ) : null}
      {canConvert ? (
        <button
          type="button"
          className="btn-card btn-card-action"
          disabled={busy || pending}
          aria-label={`Converter ${number} em fatura`}
          onClick={() => void convert()}
        >
          Converter em fatura
        </button>
      ) : null}
    </div>
  );
}
