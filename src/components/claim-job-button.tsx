"use client";

import { notify } from "@/lib/toast";
import { Banner } from "@/components/ui";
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
      notify(`${plate} ficou consigo.`);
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
        className="btn btn-primary min-h-12 w-full text-base sm:w-auto"
      >
        {pending ? "A atribuir..." : "Pegar nesta viatura"}
      </button>
      {error ? (
        <Banner tone="error" className="mt-2">{error}</Banner>
      ) : null}
    </div>
  );
}
