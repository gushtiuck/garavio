"use client";

import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import {
  approvePlanningSuggestionAction,
  rejectPlanningSuggestionAction,
} from "@/modules/planning/suggestion-actions";

export function PlanningSuggestionActions({
  suggestionId,
  scheduleId,
  canWrite,
}: {
  suggestionId: string;
  scheduleId?: string | null;
  canWrite: boolean;
}) {
  return (
    <div className="mt-3 flex flex-wrap items-start gap-2">
      {scheduleId && canWrite ? (
        <Link
          href={`/planeamento/${scheduleId}`}
          className="btn btn-secondary"
        >
          Abrir o trabalho
        </Link>
      ) : null}
      {canWrite ? (
        <>
          <ActionForm action={approvePlanningSuggestionAction} submitLabel="Aprovar" doneMessage="Sugestão aprovada.">
            <input type="hidden" name="id" value={suggestionId} />
          </ActionForm>
          <ActionForm action={rejectPlanningSuggestionAction} submitLabel="Rejeitar" look="secondary" doneMessage="Sugestão rejeitada.">
            <input type="hidden" name="id" value={suggestionId} />
          </ActionForm>
        </>
      ) : null}
    </div>
  );
}
