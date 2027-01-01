import {
  hasPermission,
  PERMISSIONS,
  type PermissionCode,
} from "@/lib/permissions";

const SETTINGS_TABS = [
  {
    id: "oficina",
    label: "Oficina",
    permission: PERMISSIONS.SETTINGS_READ,
  },
  {
    id: "capacidade",
    label: "Capacidade & Horários",
    permission: PERMISSIONS.SETTINGS_WRITE,
  },
  {
    id: "feriados",
    label: "Feriados & Encerramentos",
    permission: PERMISSIONS.SETTINGS_READ,
  },
  {
    id: "interconexao",
    label: "Integrações",
    permission: PERMISSIONS.SETTINGS_READ,
  },
  {
    id: "whatsapp",
    label: "WhatsApp",
    permission: PERMISSIONS.INTEGRATIONS_MANAGE,
  },
  {
    id: "tv",
    label: "Dispositivos TV",
    permission: PERMISSIONS.TV_MANAGE,
  },
  {
    id: "api",
    label: "API",
    permission: PERMISSIONS.INTEGRATIONS_MANAGE,
  },
  {
    id: "erros",
    label: "Erros & Webhooks",
    permission: PERMISSIONS.INTEGRATIONS_MANAGE,
  },
] as const satisfies readonly {
  id: string;
  label: string;
  permission: PermissionCode;
}[];

export type SettingsTabId = (typeof SETTINGS_TABS)[number]["id"];

export function visibleSettingsTabs(permissions: readonly string[]) {
  return SETTINGS_TABS.filter((tab) =>
    hasPermission(permissions, tab.permission),
  );
}

/** Um separador desconhecido ou sem permissão abre o primeiro. */
export function resolveSettingsTab(
  tab: string | undefined,
  permissions: readonly string[],
): SettingsTabId {
  return (
    visibleSettingsTabs(permissions).find((item) => item.id === tab)?.id ??
    "oficina"
  );
}
