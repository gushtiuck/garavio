export const PERMISSIONS = {
  DASHBOARD_READ: "dashboard.read",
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
} as const;

export type PermissionCode = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const ALL_PERMISSIONS = Object.values(PERMISSIONS);

export const ROLE_PERMISSIONS: Record<string, PermissionCode[]> = {
  ADMINISTRADOR: ALL_PERMISSIONS,
  GESTOR: [
    PERMISSIONS.DASHBOARD_READ,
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
  ],
  MECANICO: [
    PERMISSIONS.DASHBOARD_READ,
    PERMISSIONS.VEHICLES_READ,
    PERMISSIONS.CATALOG_READ,
    PERMISSIONS.AVAILABILITY_READ,
  ],
  TV: [],
};

export const ROLE_LABELS: Record<string, string> = {
  ADMINISTRADOR: "Administrador",
  GESTOR: "Gestor",
  RECECIONISTA: "Rececionista",
  MECANICO: "Mecânico",
  TV: "TV",
};

export function hasPermission(
  permissions: readonly string[],
  permission: PermissionCode,
) {
  return permissions.includes(permission);
}
