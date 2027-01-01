"use client";

import { unstable_rethrow } from "next/navigation";
import { useRef } from "react";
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
  const dialogRef = useRef<HTMLDialogElement>(null);
  const questionRef = useRef<HTMLParagraphElement>(null);

  function ask(question: string) {
    return new Promise<boolean>((resolve) => {
      const dialog = dialogRef.current;
      if (!dialog || !questionRef.current) {
        resolve(false);
        return;
      }
      questionRef.current.textContent = question;
      dialog.returnValue = "";
      dialog.addEventListener(
        "close",
        () => resolve(dialog.returnValue === "sim"),
        { once: true },
      );
      dialog.showModal();
    });
  }

  async function run(
    action: FormAction,
    formData: FormData,
  ): Promise<ActionResult> {
    const result = await runAction(action, formData);
    if (!result?.confirm) {
      return result;
    }
    if (!(await ask(result.confirm))) {
      return { cancelled: true };
    }
    formData.set("closedDayConfirmed", "1");
    return runAction(action, formData);
  }

  const dialog = (
    <dialog
      ref={dialogRef}
      aria-label="Oficina encerrada"
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-3xl bg-white p-5 shadow-xl backdrop:bg-slate-900/50"
    >
      <p className="text-lg font-semibold text-slate-900">Oficina encerrada</p>
      <p ref={questionRef} className="mt-2 text-sm text-slate-700" />
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button
          type="button"
          onClick={() => dialogRef.current?.close("nao")}
          className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => dialogRef.current?.close("sim")}
          className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
        >
          Marcar mesmo assim
        </button>
      </div>
    </dialog>
  );

  return { run, dialog };
}
