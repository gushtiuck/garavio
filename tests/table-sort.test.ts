import { describe, expect, it } from "vitest";
import { drawerHref, drawerId } from "@/lib/drawer-link";
import { needsManualSend } from "@/lib/communications";
import { nextSort, sortRows } from "@/lib/table-sort";

describe("ordenar tabelas", () => {
  it("ordena texto em português e números pelo valor", () => {
    expect(sortRows(["Zé", "Ângela", "bruno"], (row) => row, "asc")).toEqual(["Ângela", "bruno", "Zé"]);
    expect(sortRows(["FO-10", "FO-9"], (row) => row, "asc")).toEqual(["FO-9", "FO-10"]);
    expect(sortRows([10, 9, 100], (row) => row, "desc")).toEqual([100, 10, 9]);
  });

  it("deixa os vazios no fim nas duas direções", () => {
    expect(sortRows([null, 2, 1], (row) => row, "asc")).toEqual([1, 2, null]);
    expect(sortRows([null, 2, 1], (row) => row, "desc")).toEqual([2, 1, null]);
  });

  it("ao terceiro clique volta à ordem de origem", () => {
    const first = nextSort(null, "nome");
    expect(first).toEqual({ column: "nome", direction: "asc" });
    const second = nextSort(first, "nome");
    expect(second).toEqual({ column: "nome", direction: "desc" });
    expect(nextSort(second, "nome")).toBeNull();
    expect(nextSort(second, "nif")).toEqual({ column: "nif", direction: "asc" });
  });
});

describe("gaveta no endereço", () => {
  it("guarda o filtro e recusa um identificador estragado", () => {
    const id = "0b0c2f6e-3f0a-4b57-9a55-0f5d9c1e2a3b";
    expect(drawerHref("/clientes", id, " ana ")).toBe(`/clientes?q=ana&ver=${id}`);
    expect(drawerId(id)).toBe(id);
    expect(drawerId("x' OR 1=1")).toBeNull();
    expect(drawerId(undefined)).toBeNull();
  });
});

describe("envio manual", () => {
  it("só aparece quando o automático desistiu", () => {
    expect(["failed", "blocked"].every(needsManualSend)).toBe(true);
    expect(["queued", "sending", "retrying", "sent", "ignorada"].some(needsManualSend)).toBe(false);
  });
});
