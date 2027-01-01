import { hasPermission, PERMISSIONS, type PermissionCode } from "@/lib/permissions";

export type NavIconName =
  | "dashboard"
  | "myWork"
  | "productivity"
  | "reception"
  | "appointments"
  | "workOrders"
  | "planning"
  | "customers"
  | "vehicles"
  | "communications"
  | "quotes"
  | "estimates"
  | "billing"
  | "mechanics"
  | "services"
  | "availability"
  | "settings"
  | "users"
  | "audit"
  | "integrations"
  | "operation"
  | "clients"
  | "quoting"
  | "team"
  | "system";

export type NavItem = {
  href: string;
  label: string;
  icon: NavIconName;
  permission: PermissionCode;
};

export type NavGroup = {
  id: string;
  label: string;
  icon: NavIconName;
  items: NavItem[];
};

/** Primeira página de cada papel, depois de entrar. */
export function homePath(permissions: readonly string[]) {
  if (hasPermission(permissions, PERMISSIONS.DASHBOARD_READ)) return "/painel";
  if (hasPermission(permissions, PERMISSIONS.MY_WORK)) return "/trabalho";
  if (hasPermission(permissions, PERMISSIONS.TV_READ)) return "/tv";
  return "/mais";
}

export const NAV_DIRECT_ITEMS: NavItem[] = [
  {
    href: "/trabalho",
    label: "O meu trabalho",
    icon: "myWork",
    permission: PERMISSIONS.MY_WORK,
  },
  {
    href: "/painel",
    label: "Painel",
    icon: "dashboard",
    permission: PERMISSIONS.DASHBOARD_READ,
  },
  {
    href: "/produtividade",
    label: "Produtividade",
    icon: "productivity",
    permission: PERMISSIONS.PRODUCTIVITY_READ,
  },
];

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "operacao",
    label: "Operação",
    icon: "operation",
    items: [
      {
        href: "/rececao",
        label: "Receção",
        icon: "reception",
        permission: PERMISSIONS.WORK_ORDERS_WRITE,
      },
      {
        href: "/marcacoes",
        label: "Marcações",
        icon: "appointments",
        permission: PERMISSIONS.APPOINTMENTS_READ,
      },
      {
        href: "/folhas",
        label: "Folhas",
        icon: "workOrders",
        permission: PERMISSIONS.WORK_ORDERS_READ,
      },
      {
        href: "/planeamento",
        label: "Planeamento",
        icon: "planning",
        permission: PERMISSIONS.PLANNING_READ,
      },
    ],
  },
  {
    id: "clientes",
    label: "Clientes & Viaturas",
    icon: "clients",
    items: [
      {
        href: "/clientes",
        label: "Clientes",
        icon: "customers",
        permission: PERMISSIONS.CUSTOMERS_READ,
      },
      {
        href: "/veiculos",
        label: "Veículos",
        icon: "vehicles",
        permission: PERMISSIONS.VEHICLES_READ,
      },
      {
        href: "/comunicacoes",
        label: "Comunicações",
        icon: "communications",
        permission: PERMISSIONS.COMMUNICATIONS_READ,
      },
    ],
  },
  {
    id: "orcamentacao",
    label: "Orçamentação",
    icon: "quoting",
    items: [
      {
        href: "/orcamentos",
        label: "Orçamentos",
        icon: "quotes",
        permission: PERMISSIONS.QUOTES_READ,
      },
      {
        href: "/estimativas",
        label: "Estimativas",
        icon: "estimates",
        permission: PERMISSIONS.ESTIMATES_READ,
      },
      {
        href: "/faturacao",
        label: "Faturação",
        icon: "billing",
        permission: PERMISSIONS.BILLING_READ,
      },
    ],
  },
  {
    id: "equipa",
    label: "Equipa & Catálogo",
    icon: "team",
    items: [
      {
        href: "/mecanicos",
        label: "Mecânicos",
        icon: "mechanics",
        permission: PERMISSIONS.MECHANICS_READ,
      },
      {
        href: "/servicos",
        label: "Serviços",
        icon: "services",
        permission: PERMISSIONS.CATALOG_READ,
      },
      {
        href: "/disponibilidade",
        label: "Disponibilidade",
        icon: "availability",
        permission: PERMISSIONS.AVAILABILITY_READ,
      },
    ],
  },
  {
    id: "sistema",
    label: "Sistema",
    icon: "system",
    items: [
      {
        href: "/definicoes",
        label: "Definições",
        icon: "settings",
        permission: PERMISSIONS.SETTINGS_READ,
      },
      {
        href: "/utilizadores",
        label: "Utilizadores",
        icon: "users",
        permission: PERMISSIONS.USERS_MANAGE,
      },
      {
        href: "/auditoria",
        label: "Auditoria",
        icon: "audit",
        permission: PERMISSIONS.AUDIT_READ,
      },
      {
        href: "/integracoes",
        label: "Integrações",
        icon: "integrations",
        permission: PERMISSIONS.INTEGRATIONS_MANAGE,
      },
    ],
  },
];

export function isNavActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function filterNavItems(
  items: NavItem[],
  permissions: readonly string[],
) {
  return items.filter((item) => hasPermission(permissions, item.permission));
}

export function filterNavGroups(
  groups: NavGroup[],
  permissions: readonly string[],
) {
  return groups
    .map((group) => ({
      ...group,
      items: filterNavItems(group.items, permissions),
    }))
    .filter((group) => group.items.length > 0);
}

export function groupIdForPath(pathname: string, groups: NavGroup[]) {
  return (
    groups.find((group) =>
      group.items.some((item) => isNavActive(pathname, item.href)),
    )?.id ?? null
  );
}
