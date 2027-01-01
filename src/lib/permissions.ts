export const PERMISSIONS = {
  DASHBOARD_READ: "dashboard.read",
  PRODUCTIVITY_READ: "productivity.read",
  /** Só o trabalho de hoje atribuído a quem tem a sessão aberta. */
  MY_WORK: "my_work",
  WORKSHOP_READ: "workshop.read",
  WORKSHOP_WRITE: "workshop.write",
  SETTINGS_READ: "settings.read",
  SETTINGS_WRITE: "settings.write",
  USERS_MANAGE: "users.manage",
  AUDIT_READ: "audit.read",
  CUSTOMERS_READ: "customers.read",
  CUSTOMERS_WRITE: "customers.write",
  VEHICLES_READ: "vehicles.read",
  VEHICLES_WRITE: "vehicles.write",
  MECHANICS_READ: "mechanics.read",
  MECHANICS_WRITE: "mechanics.write",
  CATALOG_READ: "catalog.read",
  CATALOG_WRITE: "catalog.write",
  AVAILABILITY_READ: "availability.read",
  AVAILABILITY_WRITE: "availability.write",
  APPOINTMENTS_READ: "appointments.read",
  APPOINTMENTS_WRITE: "appointments.write",
  PLANNING_READ: "planning.read",
  PLANNING_WRITE: "planning.write",
  CAPACITY_READ: "capacity.read",
  TV_READ: "tv.read",
  TV_MANAGE: "tv.manage",
  QUOTES_READ: "quotes.read",
  QUOTES_WRITE: "quotes.write",
  QUOTES_APPROVE: "quotes.approve",
  WORK_ORDERS_READ: "work_orders.read",
  WORK_ORDERS_WRITE: "work_orders.write",
  WORK_ORDERS_EXECUTE: "work_orders.execute",
  ESTIMATES_READ: "estimates.read",
  IDENTIFICATION_READ: "identification.read",
  IDENTIFICATION_WRITE: "identification.write",
  COMMUNICATIONS_READ: "communications.read",
  COMMUNICATIONS_WRITE: "communications.write",
  COMMUNICATIONS_TEMPLATES: "communications.templates",
  BILLING_READ: "billing.read",
  BILLING_WRITE: "billing.write",
  INTEGRATIONS_MANAGE: "integrations.manage",
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

/**
 * O que cada papel pode fazer. É a única fonte: a sessão lê daqui, por isso uma
 * mudança tem efeito assim que a aplicação é atualizada.
 */
export const ROLE_PERMISSIONS: Record<string, PermissionCode[]> = {
  // Tudo, menos a página do mecânico, que só faz sentido para quem tem trabalho atribuído.
  ADMINISTRADOR: Object.values(PERMISSIONS).filter(
    (permission) => permission !== PERMISSIONS.MY_WORK,
  ),
  GESTOR: [
    PERMISSIONS.DASHBOARD_READ,
    PERMISSIONS.PRODUCTIVITY_READ,
    PERMISSIONS.WORKSHOP_READ,
    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.SETTINGS_WRITE,
    PERMISSIONS.AUDIT_READ,
    PERMISSIONS.CUSTOMERS_READ,
    PERMISSIONS.CUSTOMERS_WRITE,
    PERMISSIONS.VEHICLES_READ,
    PERMISSIONS.VEHICLES_WRITE,
    PERMISSIONS.MECHANICS_READ,
    PERMISSIONS.MECHANICS_WRITE,
    PERMISSIONS.CATALOG_READ,
    PERMISSIONS.CATALOG_WRITE,
    PERMISSIONS.AVAILABILITY_READ,
    PERMISSIONS.AVAILABILITY_WRITE,
    PERMISSIONS.APPOINTMENTS_READ,
    PERMISSIONS.APPOINTMENTS_WRITE,
    PERMISSIONS.PLANNING_READ,
    PERMISSIONS.PLANNING_WRITE,
    PERMISSIONS.CAPACITY_READ,
    PERMISSIONS.TV_READ,
    PERMISSIONS.TV_MANAGE,
    PERMISSIONS.QUOTES_READ,
    PERMISSIONS.QUOTES_WRITE,
    PERMISSIONS.QUOTES_APPROVE,
    PERMISSIONS.WORK_ORDERS_READ,
    PERMISSIONS.WORK_ORDERS_WRITE,
    PERMISSIONS.WORK_ORDERS_EXECUTE,
    PERMISSIONS.ESTIMATES_READ,
    PERMISSIONS.IDENTIFICATION_READ,
    PERMISSIONS.IDENTIFICATION_WRITE,
    PERMISSIONS.COMMUNICATIONS_READ,
    PERMISSIONS.COMMUNICATIONS_WRITE,
    PERMISSIONS.COMMUNICATIONS_TEMPLATES,
    PERMISSIONS.BILLING_READ,
    PERMISSIONS.BILLING_WRITE,
    PERMISSIONS.INTEGRATIONS_MANAGE,
  ],
  RECECIONISTA: [
    PERMISSIONS.DASHBOARD_READ,
    PERMISSIONS.WORKSHOP_READ,
    PERMISSIONS.CUSTOMERS_READ,
    PERMISSIONS.CUSTOMERS_WRITE,
    PERMISSIONS.VEHICLES_READ,
    PERMISSIONS.VEHICLES_WRITE,
    PERMISSIONS.MECHANICS_READ,
    PERMISSIONS.CATALOG_READ,
    PERMISSIONS.AVAILABILITY_READ,
    PERMISSIONS.APPOINTMENTS_READ,
    PERMISSIONS.APPOINTMENTS_WRITE,
    PERMISSIONS.PLANNING_READ,
    PERMISSIONS.CAPACITY_READ,
    PERMISSIONS.TV_READ,
    PERMISSIONS.QUOTES_READ,
    PERMISSIONS.QUOTES_WRITE,
    PERMISSIONS.QUOTES_APPROVE,
    PERMISSIONS.WORK_ORDERS_READ,
    PERMISSIONS.WORK_ORDERS_WRITE,
    // Conta o tempo e conclui serviços em nome dos mecânicos.
    PERMISSIONS.WORK_ORDERS_EXECUTE,
    PERMISSIONS.ESTIMATES_READ,
    PERMISSIONS.IDENTIFICATION_READ,
    PERMISSIONS.IDENTIFICATION_WRITE,
    PERMISSIONS.COMMUNICATIONS_READ,
    PERMISSIONS.COMMUNICATIONS_WRITE,
    PERMISSIONS.BILLING_READ,
    PERMISSIONS.BILLING_WRITE,
  ],
  MECANICO: [PERMISSIONS.MY_WORK, PERMISSIONS.WORK_ORDERS_EXECUTE],
  TV: [PERMISSIONS.TV_READ],
};

export const ROLE_LABELS: Record<string, string> = {
  ADMINISTRADOR: "Administrador",
  GESTOR: "Gestor",
  RECECIONISTA: "Rececionista",
  MECANICO: "Mecânico",
  TV: "TV",
};

export const ROLE_DESCRIPTIONS: Record<string, string> = {
  ADMINISTRADOR: "Acesso a tudo, incluindo utilizadores e dados da oficina.",
  GESTOR:
    "Gere a oficina toda, incluindo planeamento, produtividade e definições. Não gere utilizadores.",
  RECECIONISTA:
    "Clientes, veículos, marcações, receção, orçamentos, comunicações e faturação. Atualiza as reparações pelos mecânicos.",
  MECANICO:
    "Só os veículos que tem para hoje: muda o estado, conta o tempo e deixa notas.",
  TV: "Só o quadro da televisão.",
};

export function hasPermission(
  permissions: readonly string[],
  permission: PermissionCode,
) {
  return permissions.includes(permission);
}

/** Ler a fotografia e criar a ficha são permissões diferentes: aqui são precisas as duas. */
export function canCreateVehicleFromPhoto(permissions: readonly string[]) {
  return (
    hasPermission(permissions, PERMISSIONS.IDENTIFICATION_WRITE) &&
    hasPermission(permissions, PERMISSIONS.VEHICLES_WRITE)
  );
}

/** A captura mostra fichas de clientes e veículos parecidas: é preciso poder consultá-las. */
export function canUseCapture(permissions: readonly string[]) {
  return [
    PERMISSIONS.IDENTIFICATION_WRITE,
    PERMISSIONS.CUSTOMERS_READ,
    PERMISSIONS.VEHICLES_READ,
  ].every((permission) => hasPermission(permissions, permission));
}
