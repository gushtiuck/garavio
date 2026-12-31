"use client";

import { switchWorkshopAction } from "@/modules/workshops/switch-action";

export function WorkshopSwitcher({
  workshopId,
  workshops,
}: {
  workshopId: string;
  workshops: { id: string; name: string }[];
}) {
  if (workshops.length < 2) {
    return null;
  }

  return (
    <form action={switchWorkshopAction}>
      <select
        name="workshopId"
        defaultValue={workshopId}
        onChange={(event) => event.currentTarget.form?.requestSubmit()}
        className="rounded-full border border-slate-300 px-3 py-2 text-sm"
      >
        {workshops.map((workshop) => (
          <option key={workshop.id} value={workshop.id}>
            {workshop.name}
          </option>
        ))}
      </select>
    </form>
  );
}
