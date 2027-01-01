"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type ConfirmOptions = {
  title: string;
  question?: string;
  confirmLabel: string;
  /** Ação que destrói ou não se desfaz. */
  danger?: boolean;
};

/** A única janela de confirmação. Só para o que é destrutivo, irreversível ou fora do normal. */
export function useConfirm() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const answerRef = useRef<((value: boolean) => void) | null>(null);

  const answer = useCallback((value: boolean) => {
    answerRef.current?.(value);
    answerRef.current = null;
    setOptions(null);
  }, []);

  const confirm = useCallback((next: ConfirmOptions) => {
    answerRef.current?.(false);
    setOptions(next);
    return new Promise<boolean>((resolve) => {
      answerRef.current = resolve;
    });
  }, []);

  const dialog = options ? <ConfirmDialog options={options} onAnswer={answer} /> : null;
  return { confirm, dialog };
}

function ConfirmDialog({
  options,
  onAnswer,
}: {
  options: ConfirmOptions;
  onAnswer: (value: boolean) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      role="alertdialog"
      aria-label={options.title}
      onCancel={(event) => {
        event.preventDefault();
        // Sem isto, o Esc também fechava a gaveta que está por baixo.
        event.stopPropagation();
        onAnswer(false);
      }}
      className="modal w-[min(26rem,calc(100vw-2rem))]"
    >
      <p className="text-lg font-bold">{options.title}</p>
      {options.question ? <p className="mt-2 text-sm text-slate-700">{options.question}</p> : null}
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" autoFocus onClick={() => onAnswer(false)} className="btn btn-secondary">
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => onAnswer(true)}
          className={`btn ${options.danger ? "btn-danger-solid" : "btn-primary"}`}
        >
          {options.confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
