"use client";

import { createContext, useContext } from "react";
import type { DraftScope } from "@/lib/form-draft";

const UserScopeContext = createContext<DraftScope | null>(null);

/** Oficina e utilizador da sessão, para separar o que fica guardado no computador. */
export function UserScope({
  workshopId,
  userId,
  children,
}: DraftScope & { children: React.ReactNode }) {
  return (
    <UserScopeContext.Provider value={{ workshopId, userId }}>{children}</UserScopeContext.Provider>
  );
}

export function useUserScope() {
  return useContext(UserScopeContext);
}
