"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useActionRunner, type FormAction } from "@/components/action-runner";
import { BackToList } from "@/components/back-to-list";
import { FreshForm } from "@/components/fresh-form";
import { listUrl } from "@/lib/list-return";

export function ActionForm({
  action,
  submitLabel,
  returnTo,
  record,
  children,
}: {
  action: FormAction;
  submitLabel: string;
  /** Lista a que se volta depois de guardar. Sem isto, a página mantém-se. */
  returnTo?: string;
  /** Registo em edição, para o formulário acompanhar os dados do servidor. */
  record?: unknown;
  children: React.ReactNode;
}) {
  if (returnTo) {
    return (
      <FreshForm version={record ? JSON.stringify(record) : ""}>
        <ReturningForm
          action={action}
          submitLabel={submitLabel}
          returnTo={returnTo}
        >
          {children}
        </ReturningForm>
      </FreshForm>
    );
  }
  return (
    <StayingForm action={action} submitLabel={submitLabel}>
      {children}
    </StayingForm>
  );
}

function ReturningForm({
  action,
  submitLabel,
  returnTo,
  children,
}: {
  action: FormAction;
  submitLabel: string;
  returnTo: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const { run, dialog } = useActionRunner();

  // onSubmit em vez de action: o React limpa o formulário depois de uma action,
  // e um erro de validação apagava o que já estava escrito.
  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        setMessage(null);
        startTransition(async () => {
          const result = await run(action, formData);
          if (result?.error) {
            setMessage(result.error);
            return;
          }
          if (result?.cancelled) {
            return;
          }
          router.push(listUrl(returnTo));
        });
      }}
    >
      {children}
      {dialog}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="submit"
          disabled={pending}
          className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {pending ? "A guardar..." : submitLabel}
        </button>
        <BackToList href={returnTo} label="Cancelar" />
      </div>
      {message ? (
        <p role="alert" className="text-sm text-red-700">
          {message}
        </p>
      ) : null}
    </form>
  );
}

function StayingForm({
  action,
  submitLabel,
  children,
}: {
  action: FormAction;
  submitLabel: string;
  children: React.ReactNode;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const { run, dialog } = useActionRunner();

  return (
    <form
      className="space-y-3"
      action={async (formData) => {
        const result = await run(action, formData);
        if (result?.error) {
          setMessage(result.error);
          return;
        }
        setMessage(
          result?.cancelled ? null : (result?.message ?? "Guardado."),
        );
      }}
    >
      {children}
      {dialog}
      <button
        type="submit"
        className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
      >
        {submitLabel}
      </button>
      {message ? <p className="text-sm text-slate-600">{message}</p> : null}
    </form>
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
}: {
  label: string;
  name: string;
  defaultValue?: string | number | null;
  type?: string;
  required?: boolean;
  placeholder?: string;
  autoComplete?: string;
}) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <input
        name={name}
        type={type}
        required={required}
        defaultValue={defaultValue ?? ""}
        placeholder={placeholder}
        autoComplete={autoComplete}
        className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
      />
    </label>
  );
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
    <label className="block text-sm font-medium text-slate-700">
      {label}
      <textarea
        name={name}
        defaultValue={defaultValue ?? ""}
        className="mt-1 min-h-24 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base"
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
    <label className="flex items-center gap-2 text-sm text-slate-700">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} />
      {label}
    </label>
  );
}
