import { describe, expect, it } from "vitest";
import { hasPermission, PERMISSIONS, ROLE_PERMISSIONS } from "@/lib/permissions";

describe("permissões", () => {
  it("dá ao administrador gestão de utilizadores", () => {
    expect(
      hasPermission(ROLE_PERMISSIONS.ADMINISTRADOR, PERMISSIONS.USERS_MANAGE),
    ).toBe(true);
  });

  it("não dá ao mecânico escrita da oficina", () => {
    expect(
      hasPermission(ROLE_PERMISSIONS.MECANICO, PERMISSIONS.WORKSHOP_WRITE),
    ).toBe(false);
  });

  it("deixa o papel TV sem permissões de aplicação", () => {
    expect(ROLE_PERMISSIONS.TV).toEqual([]);
  });

  it("permite à rececionista gerir clientes e veículos", () => {
    expect(
      hasPermission(ROLE_PERMISSIONS.RECECIONISTA, PERMISSIONS.CUSTOMERS_WRITE),
    ).toBe(true);
    expect(
      hasPermission(ROLE_PERMISSIONS.RECECIONISTA, PERMISSIONS.CATALOG_WRITE),
    ).toBe(false);
  });
});
