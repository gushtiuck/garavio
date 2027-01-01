"use client";

import { unstable_rethrow } from "next/navigation";
import { useConfirm } from "@/components/confirm-dialog";
import { clientErrorMessage } from "@/lib/client-errors";

export type ActionResult = {
  error?: string;
  ok?: boolean;
  message?: string;
  /** Pergunta a fazer antes de repetir a ação já confirmada. */
  confirm?: string;
  cancelled?: boolean;
} | void;

export type FormAction = (formData: FormData) => Promise<ActionResult>;

/** Uma falha no pedido aparece no formulário, sem deitar abaixo a página. */
export async function runAction(action: FormAction, formData: FormData) {
  try {
    return await action(formData);
  } catch (error) {
    // Os redirecionamentos do Next também chegam aqui como exceções.
    unstable_rethrow(error);
    console.error(error);
    return { error: clientErrorMessage(error) };
  }
}

/** Corre uma ação e, se o servidor pedir confirmação, pergunta antes de continuar. */
export function useActionRunner() {
  const { confirm, dialog } = useConfirm();

  async function run(
    action: FormAction,
    formData: FormData,
  ): Promise<ActionResult> {
    const result = await runAction(action, formData);
    if (!result?.confirm) {
      return result;
    }
    const accepted = await confirm({
      title: "Oficina encerrada",
      question: result.confirm,
      confirmLabel: "Marcar mesmo assim",
    });
    if (!accepted) {
      return { cancelled: true };
    }
    formData.set("closedDayConfirmed", "1");
    return runAction(action, formData);
  }

  return { run, confirm, dialog };
}
