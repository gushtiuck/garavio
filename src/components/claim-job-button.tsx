"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { runAction } from "@/components/action-runner";
import { claimJobAction } from "@/modules/my-work/actions";

export function ClaimJobButton({ id, plate }: { id: string; plate: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function claim() {
    setError(null);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("id", id);
      const result = await runAction(claimJobAction, formData);
      if (result?.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <div>
      <button
        type="button"
        onClick={claim}
        disabled={pending}
        aria-label={`Pegar na viatura ${plate}`}
        className="min-h-12 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-base font-semibold text-white disabled:opacity-60 sm:w-auto"
      >
        {pending ? "A atribuir..." : "Pegar nesta viatura"}
      </button>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      ) : null}
    </div>
  );
}
