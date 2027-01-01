"use client";

import { useState } from "react";
import { ROLE_DESCRIPTIONS, ROLE_LABELS } from "@/lib/permissions";

const SELECT =
  "mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base";

/** Papel do utilizador e, para um mecânico, a ficha de onde vem o trabalho dele. */
export function UserRoleFields({
  roleCode,
  mechanicId,
  mechanics,
}: {
  roleCode: string;
  mechanicId: string;
  mechanics: { id: string; name: string }[];
}) {
  const [role, setRole] = useState(roleCode);

  return (
    <>
      <label className="block text-sm font-medium text-slate-700">
        Papel
        <select
          name="roleCode"
          value={role}
          onChange={(event) => setRole(event.target.value)}
          className={SELECT}
        >
          {Object.entries(ROLE_LABELS).map(([code, label]) => (
            <option key={code} value={code}>
              {label}
            </option>
          ))}
        </select>
        <span className="mt-1 block font-normal text-slate-600">
          {ROLE_DESCRIPTIONS[role]}
        </span>
      </label>
      {role === "MECANICO" ? (
        <label className="block text-sm font-medium text-slate-700">
          Ficha de mecânico
          <select
            name="mechanicId"
            defaultValue={mechanicId}
            required
            className={SELECT}
          >
            <option value="" disabled>
              Escolher ficha
            </option>
            {mechanics.map((mechanic) => (
              <option key={mechanic.id} value={mechanic.id}>
                {mechanic.name}
              </option>
            ))}
            <option value="nova">Criar ficha nova com este nome</option>
          </select>
          <span className="mt-1 block font-normal text-slate-600">
            É por esta ficha que se sabe que veículos lhe estão atribuídos.
          </span>
        </label>
      ) : null}
    </>
  );
}
