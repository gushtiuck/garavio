import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "@/lib/permissions";
import {
  filterNavGroups,
  groupIdForPath,
  isNavActive,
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

  it("abre o grupo da rota atual", () => {
    expect(groupIdForPath("/marcacoes/nova", NAV_GROUPS)).toBe("operacao");
    expect(groupIdForPath("/faturacao", NAV_GROUPS)).toBe("orcamentacao");
    expect(groupIdForPath("/painel", NAV_GROUPS)).toBeNull();
  });
});
