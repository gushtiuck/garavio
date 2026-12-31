import { describe, expect, it } from "vitest";
import {
  flagSql,
  labelSql,
  matchesSearch,
  searchCondition,
  searchTerms,
} from "@/lib/list-search";

describe("filtro das listas", () => {
  it("ignora acentos, maiúsculas e espaços a mais", () => {
    expect(searchTerms("  João  SILVA ")).toEqual(["joao", "silva"]);
    expect(matchesSearch("joao", { contains: ["João Conceição"] })).toBe(true);
    expect(matchesSearch("CONCEIÇÃO", { contains: ["joao conceicao"] })).toBe(true);
  });

  it("exige todas as palavras, em qualquer campo", () => {
    const fields = { contains: ["Ana Costa", "ana@oficina.pt", null, 60] };
    expect(matchesSearch("costa oficina", fields)).toBe(true);
    expect(matchesSearch("costa 60", fields)).toBe(true);
    expect(matchesSearch("costa porto", fields)).toBe(false);
  });

  it("mostra tudo sem filtro", () => {
    expect(matchesSearch("", { contains: [] })).toBe(true);
    expect(matchesSearch(undefined, { contains: [] })).toBe(true);
    expect(searchCondition("  ", { contains: ["c.name"] })).toEqual({
      sql: "TRUE",
      values: [],
    });
  });

  it("não confunde ativo com inativo", () => {
    expect(matchesSearch("ativo", { contains: ["Rui"], words: ["inativo"] })).toBe(false);
    expect(matchesSearch("ativo", { contains: ["Rui"], words: ["ativo"] })).toBe(true);
    expect(matchesSearch("inat", { contains: ["Rui"], words: ["inativo"] })).toBe(true);
  });

  it("passa o texto do utilizador só como parâmetro", () => {
    const attack = "x';DROP";
    const condition = searchCondition(
      `${attack} 50%`,
      { contains: ["c.name"], words: ["c.status"] },
      2,
    );
    expect(condition.sql).not.toContain("drop");
    expect(condition.sql).toContain("$2::text");
    expect(condition.sql).toContain("$3::text");
    expect(condition.values).toEqual(["x';drop", "50\\%"]);
  });

  it("escreve etiquetas com plicas sem partir o SQL", () => {
    expect(labelSql("a.x", [{ value: "a", label: "d'água" }])).toBe(
      "CASE a.x WHEN 'a' THEN 'd''água' ELSE a.x END",
    );
    expect(flagSql("a.on", "ativo", "inativo")).toBe(
      "CASE WHEN a.on THEN 'ativo' ELSE 'inativo' END",
    );
  });
});
