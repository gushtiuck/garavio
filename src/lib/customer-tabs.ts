import { canUseCapture, hasPermission, PERMISSIONS } from "@/lib/permissions";

const withPermission =
  (permission: (typeof PERMISSIONS)[keyof typeof PERMISSIONS]) =>
  (permissions: readonly string[]) =>
    hasPermission(permissions, permission);

const CUSTOMER_TABS = [
  { id: "dados", label: "Dados", allowed: withPermission(PERMISSIONS.CUSTOMERS_READ) },
  { id: "viaturas", label: "Viaturas", allowed: withPermission(PERMISSIONS.CUSTOMERS_READ) },
  { id: "reparacoes", label: "Reparações", allowed: withPermission(PERMISSIONS.WORK_ORDERS_READ) },
  { id: "notas", label: "Notas", allowed: withPermission(PERMISSIONS.WORK_ORDERS_READ) },
  { id: "documentos", label: "Documentos", allowed: canUseCapture },
  {
    id: "comunicacoes",
    label: "Comunicações",
    allowed: withPermission(PERMISSIONS.COMMUNICATIONS_READ),
  },
] as const;

export type CustomerTabId = (typeof CUSTOMER_TABS)[number]["id"];

export function visibleCustomerTabs(permissions: readonly string[]) {
  return CUSTOMER_TABS.filter((tab) => tab.allowed(permissions)).map(({ id, label }) => ({
    id,
    label,
  }));
}

/** Um separador desconhecido ou sem permissão abre os dados. */
export function resolveCustomerTab(
  tab: string | undefined,
  permissions: readonly string[],
): CustomerTabId {
  return visibleCustomerTabs(permissions).find((item) => item.id === tab)?.id ?? "dados";
}
