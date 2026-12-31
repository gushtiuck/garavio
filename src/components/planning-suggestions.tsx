"use client";

import { ActionForm } from "@/components/action-form";
import {
  approvePlanningSuggestionAction,
  rejectPlanningSuggestionAction,
} from "@/modules/planning/suggestion-actions";

export function PlanningSuggestionActions({ suggestionId }: { suggestionId: string }) {
  return (
    <div className="mt-3 flex flex-wrap gap-2">
      <ActionForm action={approvePlanningSuggestionAction} submitLabel="Aprovar">
        <input type="hidden" name="id" value={suggestionId} />
      </ActionForm>
      <ActionForm action={rejectPlanningSuggestionAction} submitLabel="Rejeitar">
        <input type="hidden" name="id" value={suggestionId} />
      </ActionForm>
    </div>
  );
}
