import { describe, expect, it } from "vitest";
import { PERMISSIONS, ROLE_PERMISSIONS } from "@/lib/permissions";
import {
  filterNavGroups,
  filterNavItems,
  groupIdForPath,
  homePath,
  isNavActive,
  NAV_DIRECT_ITEMS,
  NAV_GROUPS,
} from "@/lib/navigation";

describe("navegação", () => {
  it("marca a rota atual e as páginas internas como ativas", () => {
    expect(isNavActive("/folhas", "/folhas")).toBe(true);
    expect(isNavActive("/folhas/abc", "/folhas")).toBe(true);
    expect(isNavActive("/folha", "/folhas")).toBe(false);
    expect(isNavActive("/painel", "/produtividade")).toBe(false);
  });

  it("esconde grupos sem itens permitidos", () => {
    const groups = filterNavGroups(NAV_GROUPS, [PERMISSIONS.CUSTOMERS_READ]);
    expect(groups.map((group) => group.id)).toEqual(["clientes"]);
    expect(groups[0]?.items.map((item) => item.href)).toEqual(["/clientes"]);
  });

  it("cria veículos por fotografia dentro do menu Veículos", () => {
    const hrefs = NAV_GROUPS.flatMap((group) => group.items.map((item) => item.href));
    expect(hrefs).not.toContain("/identificacao");
    expect(groupIdForPath("/veiculos/fotografia", NAV_GROUPS)).toBe("clientes");
  });

  it("mostra ao mecânico só o trabalho dele", () => {
    const permissions = ROLE_PERMISSIONS.MECANICO!;
    expect(filterNavGroups(NAV_GROUPS, permissions)).toEqual([]);
    expect(
      filterNavItems(NAV_DIRECT_ITEMS, permissions).map((item) => item.href),
    ).toEqual(["/trabalho"]);
  });

  it("abre cada papel na sua primeira página", () => {
    expect(homePath(ROLE_PERMISSIONS.ADMINISTRADOR!)).toBe("/painel");
    expect(homePath(ROLE_PERMISSIONS.RECECIONISTA!)).toBe("/painel");
    expect(homePath(ROLE_PERMISSIONS.MECANICO!)).toBe("/trabalho");
    expect(homePath(ROLE_PERMISSIONS.TV!)).toBe("/tv");
  });

  it("abre o grupo da rota atual", () => {
    expect(groupIdForPath("/marcacoes/nova", NAV_GROUPS)).toBe("operacao");
    expect(groupIdForPath("/faturacao", NAV_GROUPS)).toBe("orcamentacao");
    expect(groupIdForPath("/painel", NAV_GROUPS)).toBeNull();
  });
});
