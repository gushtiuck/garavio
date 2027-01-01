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

  it("limita o mecânico ao trabalho dele", () => {
    expect(ROLE_PERMISSIONS.MECANICO).toEqual([
      PERMISSIONS.MY_WORK,
      PERMISSIONS.WORK_ORDERS_EXECUTE,
    ]);
  });

  it("só dá a página do mecânico ao mecânico", () => {
    for (const role of ["ADMINISTRADOR", "GESTOR", "RECECIONISTA", "TV"]) {
      expect(hasPermission(ROLE_PERMISSIONS[role]!, PERMISSIONS.MY_WORK)).toBe(false);
    }
  });

  it("reserva a produtividade à gestão", () => {
    expect(
      hasPermission(ROLE_PERMISSIONS.GESTOR, PERMISSIONS.PRODUCTIVITY_READ),
    ).toBe(true);
    expect(
      hasPermission(ROLE_PERMISSIONS.RECECIONISTA, PERMISSIONS.PRODUCTIVITY_READ),
    ).toBe(false);
  });

  it("deixa a receção executar as folhas pelos mecânicos, mas não o contrário", () => {
    expect(
      hasPermission(ROLE_PERMISSIONS.RECECIONISTA, PERMISSIONS.WORK_ORDERS_WRITE),
    ).toBe(true);
    expect(
      hasPermission(ROLE_PERMISSIONS.RECECIONISTA, PERMISSIONS.WORK_ORDERS_EXECUTE),
    ).toBe(true);
    expect(
      hasPermission(ROLE_PERMISSIONS.MECANICO, PERMISSIONS.WORK_ORDERS_EXECUTE),
    ).toBe(true);
    expect(
      hasPermission(ROLE_PERMISSIONS.MECANICO, PERMISSIONS.WORK_ORDERS_WRITE),
    ).toBe(false);
  });

  it("dá leitura de estimativas aos papéis operacionais e não à TV", () => {
    expect(
      hasPermission(ROLE_PERMISSIONS.GESTOR, PERMISSIONS.ESTIMATES_READ),
    ).toBe(true);
    expect(
      hasPermission(ROLE_PERMISSIONS.RECECIONISTA, PERMISSIONS.ESTIMATES_READ),
    ).toBe(true);
    expect(
      hasPermission(ROLE_PERMISSIONS.TV, PERMISSIONS.ESTIMATES_READ),
    ).toBe(false);
  });

  it("dá identificação à receção, sem TV", () => {
    expect(
      hasPermission(ROLE_PERMISSIONS.RECECIONISTA, PERMISSIONS.IDENTIFICATION_WRITE),
    ).toBe(true);
    expect(
      hasPermission(ROLE_PERMISSIONS.MECANICO, PERMISSIONS.IDENTIFICATION_WRITE),
    ).toBe(false);
    expect(
      hasPermission(ROLE_PERMISSIONS.TV, PERMISSIONS.IDENTIFICATION_READ),
    ).toBe(false);
  });

  it("dá comunicações à receção e templates só à gestão", () => {
    expect(
      hasPermission(ROLE_PERMISSIONS.RECECIONISTA, PERMISSIONS.COMMUNICATIONS_WRITE),
    ).toBe(true);
    expect(
      hasPermission(
        ROLE_PERMISSIONS.RECECIONISTA,
        PERMISSIONS.COMMUNICATIONS_TEMPLATES,
      ),
    ).toBe(false);
    expect(
      hasPermission(ROLE_PERMISSIONS.GESTOR, PERMISSIONS.COMMUNICATIONS_TEMPLATES),
    ).toBe(true);
    expect(
      hasPermission(ROLE_PERMISSIONS.MECANICO, PERMISSIONS.COMMUNICATIONS_READ),
    ).toBe(false);
    expect(
      hasPermission(ROLE_PERMISSIONS.TV, PERMISSIONS.COMMUNICATIONS_READ),
    ).toBe(false);
  });

  it("dá faturação à receção e integrações só à gestão", () => {
    expect(
      hasPermission(ROLE_PERMISSIONS.RECECIONISTA, PERMISSIONS.BILLING_WRITE),
    ).toBe(true);
    expect(
      hasPermission(ROLE_PERMISSIONS.RECECIONISTA, PERMISSIONS.INTEGRATIONS_MANAGE),
    ).toBe(false);
    expect(
      hasPermission(ROLE_PERMISSIONS.GESTOR, PERMISSIONS.INTEGRATIONS_MANAGE),
    ).toBe(true);
    expect(
      hasPermission(ROLE_PERMISSIONS.MECANICO, PERMISSIONS.BILLING_READ),
    ).toBe(false);
    expect(
      hasPermission(ROLE_PERMISSIONS.TV, PERMISSIONS.BILLING_READ),
    ).toBe(false);
  });
});
