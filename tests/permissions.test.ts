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

  it("dá ao papel TV apenas leitura do quadro", () => {
    expect(ROLE_PERMISSIONS.TV).toEqual([PERMISSIONS.TV_READ]);
    expect(
      hasPermission(ROLE_PERMISSIONS.TV, PERMISSIONS.APPOINTMENTS_WRITE),
    ).toBe(false);
  });

  it("permite à rececionista gerir clientes, veículos e marcações", () => {
    expect(
      hasPermission(ROLE_PERMISSIONS.RECECIONISTA, PERMISSIONS.CUSTOMERS_WRITE),
    ).toBe(true);
    expect(
      hasPermission(ROLE_PERMISSIONS.RECECIONISTA, PERMISSIONS.APPOINTMENTS_WRITE),
    ).toBe(true);
    expect(
      hasPermission(ROLE_PERMISSIONS.RECECIONISTA, PERMISSIONS.PLANNING_WRITE),
    ).toBe(false);
    expect(
      hasPermission(ROLE_PERMISSIONS.RECECIONISTA, PERMISSIONS.CATALOG_WRITE),
    ).toBe(false);
    expect(
      hasPermission(ROLE_PERMISSIONS.RECECIONISTA, PERMISSIONS.QUOTES_APPROVE),
    ).toBe(true);
  });

  it("dá ao mecânico leitura de orçamentos sem aprovação", () => {
    expect(
      hasPermission(ROLE_PERMISSIONS.MECANICO, PERMISSIONS.QUOTES_READ),
    ).toBe(true);
    expect(
      hasPermission(ROLE_PERMISSIONS.MECANICO, PERMISSIONS.QUOTES_WRITE),
    ).toBe(false);
    expect(
      hasPermission(ROLE_PERMISSIONS.TV, PERMISSIONS.QUOTES_READ),
    ).toBe(false);
  });
});
