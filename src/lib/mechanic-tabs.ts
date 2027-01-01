import {
  hasPermission,
  PERMISSIONS,
  type PermissionCode,
} from "@/lib/permissions";

const MECHANIC_TABS = [
  { id: "dados", label: "Dados", permission: PERMISSIONS.MECHANICS_READ },
  { id: "reparacoes", label: "Reparações", permission: PERMISSIONS.WORK_ORDERS_READ },
  { id: "horario", label: "Horário", permission: PERMISSIONS.MECHANICS_READ },
  { id: "ausencias", label: "Ausências", permission: PERMISSIONS.MECHANICS_READ },
] as const satisfies readonly {
  id: string;
  label: string;
  permission: PermissionCode;
}[];

export type MechanicTabId = (typeof MECHANIC_TABS)[number]["id"];

export function visibleMechanicTabs(permissions: readonly string[]) {
  return MECHANIC_TABS.filter((tab) => hasPermission(permissions, tab.permission));
}

/** Um separador desconhecido ou sem permissão abre os dados. */
export function resolveMechanicTab(
  tab: string | undefined,
  permissions: readonly string[],
): MechanicTabId {
  return visibleMechanicTabs(permissions).find((item) => item.id === tab)?.id ?? "dados";
}
