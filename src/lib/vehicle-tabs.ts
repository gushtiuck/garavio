import {
  hasPermission,
  PERMISSIONS,
  type PermissionCode,
} from "@/lib/permissions";

export const VEHICLE_TABS = [
  { id: "dados", label: "Dados", permission: PERMISSIONS.VEHICLES_READ },
  { id: "proprietario", label: "Proprietário", permission: PERMISSIONS.VEHICLES_WRITE },
  { id: "historico", label: "Histórico", permission: PERMISSIONS.VEHICLES_READ },
  { id: "anexos", label: "Anexos", permission: PERMISSIONS.VEHICLES_READ },
  { id: "funcoes", label: "Funções", permission: PERMISSIONS.VEHICLES_READ },
  { id: "reparacoes", label: "Reparações", permission: PERMISSIONS.WORK_ORDERS_READ },
] as const satisfies readonly {
  id: string;
  label: string;
  permission: PermissionCode;
}[];

export type VehicleTabId = (typeof VEHICLE_TABS)[number]["id"];

export function visibleVehicleTabs(permissions: readonly string[]) {
  return VEHICLE_TABS.filter((tab) => {
    if (!hasPermission(permissions, tab.permission)) return false;
    if (tab.id === "funcoes") {
      return (
        hasPermission(permissions, PERMISSIONS.WORK_ORDERS_WRITE) ||
        hasPermission(permissions, PERMISSIONS.APPOINTMENTS_WRITE)
      );
    }
    return true;
  });
}

/** Um separador desconhecido ou sem permissão abre o primeiro visível. */
export function resolveVehicleTab(
  tab: string | undefined,
  permissions: readonly string[],
): VehicleTabId {
  const requested = tab === "fotografias" ? "anexos" : tab;
  return (
    visibleVehicleTabs(permissions).find((item) => item.id === requested)?.id ??
    "dados"
  );
}
