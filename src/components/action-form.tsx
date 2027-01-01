"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { requestFormReset } from "react-dom";
import { useActionRunner, type FormAction } from "@/components/action-runner";
import { BackToList } from "@/components/back-to-list";
import type { ConfirmOptions } from "@/components/confirm-dialog";
import { DraftNote } from "@/components/draft-note";
import { FreshForm } from "@/components/fresh-form";
import { Banner } from "@/components/ui";
import { useFormDraft } from "@/components/use-draft";
import { draftVersion } from "@/lib/form-draft";
import { listUrl } from "@/lib/list-return";
import { applyMask, MASK_INPUT, maskedCaret, maskWarning, type MaskKind } from "@/lib/masks";
import { notify } from "@/lib/toast";

type ButtonLook = "primary" | "secondary" | "danger";

type ActionFormProps = {
  action: FormAction;
  submitLabel: string;
  /** Lista a que se volta depois de guardar. Sem isto, a página mantém-se. */
  returnTo?: string;
  /** Registo em edição, para o formulário acompanhar os dados do servidor. */
  record?: unknown;
  /** Nome do rascunho local. Sem nome, nada fica guardado no computador. */
  draft?: string;
  look?: ButtonLook;
  /** Pergunta antes de enviar: só para o que é destrutivo ou irreversível. */
  confirm?: ConfirmOptions;
  doneMessage?: string;
  /** Deixa os campos como estão depois de guardar: formulários de definições. */
  keepValues?: boolean;
  /** Depois de guardar, antes de voltar à lista. */
  onSaved?: () => void;
  /** Ao cancelar e voltar à lista. */
  onCancel?: () => void;
  children?: React.ReactNode;
};

export function ActionForm(props: ActionFormProps) {
  // Descartar o rascunho recria o formulário, com os valores de origem.
  const [round, setRound] = useState(0);
  const body = <FormBody key={round} {...props} onDiscard={() => setRound(round + 1)} />;
  if (!props.returnTo) return body;
  return (
    <FreshForm version={props.record ? JSON.stringify(props.record) : ""}>{body}</FreshForm>
  );
}

const LOOKS: Record<ButtonLook, string> = {
  primary: "btn btn-primary",
  secondary: "btn btn-secondary",
  danger: "btn btn-danger",
};

function FormBody({
  action,
  submitLabel,
  returnTo,
  record,
  draft,
  look = "primary",
  confirm: question,
  doneMessage = "Guardado.",
  onSaved,
  onCancel,
  onDiscard,
  keepValues = false,
  children,
}: ActionFormProps & { onDiscard: () => void }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const sending = useRef(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const { run, confirm, dialog } = useActionRunner();
  const saved = useFormDraft(formRef, draft, draftVersion(record));

  // onSubmit em vez de action: o React limpa o formulário depois de uma action,
  // e um erro de validação apagava o que já estava escrito.
  async function submit(form: HTMLFormElement) {
    // O estado só muda no desenho seguinte; a referência trava já o segundo clique.
    if (sending.current) return;
    sending.current = true;
    const formData = new FormData(form);
    setError(null);
    // Fora da transição: lá dentro, a janela só aparecia depois de tudo acabar.
    if (question && !(await confirm(question))) {
      sending.current = false;
      return;
    }
    startTransition(async () => {
      try {
        const result = await run(action, formData);
        if (result?.error) {
          setError(result.error);
          return;
        }
        if (result?.cancelled) return;
        saved.forget();
        onSaved?.();
        notify(result?.message ?? doneMessage);
        if (returnTo) router.push(listUrl(returnTo));
        else if (!keepValues) startTransition(() => requestFormReset(form));
      } finally {
        sending.current = false;
      }
    });
  }

  return (
    <>
      <form
        ref={formRef}
        className="space-y-3"
        onInput={draft ? saved.keep : undefined}
        onChange={draft ? saved.keep : undefined}
        onSubmit={(event) => {
          event.preventDefault();
          void submit(event.currentTarget);
        }}
      >
        {saved.restored ? (
          <DraftNote
            onDiscard={() => {
              saved.forget();
              onDiscard();
            }}
          />
        ) : null}
        {children}
        {error ? <Banner tone="error">{error}</Banner> : null}
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={pending} className={LOOKS[look]}>
            {pending ? "A guardar..." : submitLabel}
          </button>
          {returnTo ? (
            <BackToList
              href={returnTo}
              label="Cancelar"
              onLeave={() => {
                saved.forget();
                onCancel?.();
              }}
            />
          ) : null}
        </div>
      </form>
      {dialog}
    </>
  );
}

export function Field({
  label,
  name,
  defaultValue,
  type = "text",
  required = false,
  placeholder,
  autoComplete,
  mask,
  hint,
  onBlurValue,
}: {
  label: string;
  name: string;
  defaultValue?: string | number | null;
  type?: string;
  required?: boolean;
  placeholder?: string;
  autoComplete?: string;
  /** Formata enquanto se escreve ou cola. */
  mask?: MaskKind;
  hint?: string;
  onBlurValue?: (value: string) => void;
}) {
  const [warning, setWarning] = useState<string | null>(null);
  const look = mask ? MASK_INPUT[mask] : {};
  return (
    <label className="label">
      {label}
      {required ? " *" : ""}
      <input
        name={name}
        type={type}
        required={required}
        defaultValue={defaultValue ?? ""}
        placeholder={placeholder ?? look.placeholder}
        inputMode={look.inputMode}
        autoCapitalize={look.autoCapitalize}
        autoComplete={autoComplete ?? (mask ? "off" : undefined)}
        aria-invalid={warning ? true : undefined}
        onChange={
          mask
            ? (event) => {
                maskInput(mask, event.currentTarget);
                setWarning(null);
              }
            : undefined
        }
        onBlur={(event) => {
          const value = event.currentTarget.value;
          if (mask) setWarning(maskWarning(mask, value));
          onBlurValue?.(value);
        }}
        className={`field mt-1 ${warning ? "field-warn" : ""}`}
      />
      {warning ? <span className="mt-1 block font-normal text-amber-900">{warning}</span> : null}
      {hint ? <span className="mt-1 block font-normal text-slate-600">{hint}</span> : null}
    </label>
  );
}

/** Formata o campo sem o cursor saltar para o fim quando se corrige a meio. */
function maskInput(kind: MaskKind, input: HTMLInputElement) {
  const masked = applyMask(kind, input.value);
  if (masked === input.value) return;
  const caret = maskedCaret(input.value.slice(0, input.selectionStart ?? undefined), masked);
  input.value = masked;
  if (document.activeElement === input) input.setSelectionRange(caret, caret);
}

export function TextArea({
  label,
  name,
  defaultValue,
}: {
  label: string;
  name: string;
  defaultValue?: string | null;
}) {
  return (
    <label className="label">
      {label}
      <textarea
        name={name}
        defaultValue={defaultValue ?? ""}
        className="field mt-1 min-h-24"
      />
    </label>
  );
}

export function Check({
  label,
  name,
  defaultChecked,
}: {
  label: string;
  name: string;
  defaultChecked?: boolean;
}) {
  return (
    <label className="flex min-h-9 items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="size-4" />
      {label}
    </label>
  );
}
