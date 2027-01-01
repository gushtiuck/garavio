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
          className="rounded-xl border border-slate-300 px-3 py-2 text-sm font-medium"
        >
          Abrir o trabalho
        </Link>
      ) : null}
      {canWrite ? (
        <>
          <ActionForm action={approvePlanningSuggestionAction} submitLabel="Aprovar">
            <input type="hidden" name="id" value={suggestionId} />
          </ActionForm>
          <ActionForm action={rejectPlanningSuggestionAction} submitLabel="Rejeitar">
            <input type="hidden" name="id" value={suggestionId} />
          </ActionForm>
        </>
      ) : null}
    </div>
  );
}
