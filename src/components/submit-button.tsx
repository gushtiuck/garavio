"use client";

import { useFormStatus } from "react-dom";

/** Botão de um formulário com `action=`: fica parado enquanto o pedido corre. */
export function SubmitButton({
  children,
  pendingLabel = "A guardar...",
  className = "btn btn-primary",
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  className?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className}>
      {pending ? pendingLabel : children}
    </button>
  );
}
