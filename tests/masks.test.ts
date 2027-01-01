import { describe, expect, it } from "vitest";
import { applyMask, maskedCaret, maskWarning, parsePastedContact } from "@/lib/masks";

describe("máscaras", () => {
  it("formata a matrícula portuguesa enquanto se escreve", () => {
    expect(applyMask("plate", "a")).toBe("A");
    expect(applyMask("plate", "aa1")).toBe("AA-1");
    expect(applyMask("plate", "aa 12 bb")).toBe("AA-12-BB");
    expect(applyMask("plate", "00-72-th")).toBe("00-72-TH");
  });

  it("não parte uma matrícula estrangeira em pares", () => {
    expect(applyMask("plate", "1234 BCD")).toBe("1234BCD");
    expect(applyMask("plate", "A1B2")).toBe("A1B2");
  });

  it("limpa o NIF, o telefone e o código postal", () => {
    expect(applyMask("nif", "PT 123 456 789 0")).toBe("123456789");
    expect(applyMask("phone", "912345678")).toBe("912 345 678");
    expect(applyMask("phone", "+351912345678")).toBe("+351 912 345 678");
    expect(applyMask("phone", "0034 600 111 222")).toBe("+34600111222");
    expect(applyMask("postalCode", "4000123")).toBe("4000-123");
  });

  it("deixa como está um campo com dois números", () => {
    expect(applyMask("phone", "219000000 / 912345678")).toBe("219000000 / 912345678");
  });

  it("mantém o cursor onde se estava a corrigir", () => {
    // "AA-1|2-BB": três caracteres escritos antes do cursor.
    expect(maskedCaret("AA-1", "AA-12-BB")).toBe(4);
    expect(maskedCaret("", "AA-12-BB")).toBe(0);
    expect(maskedCaret("AA12BB", "AA-12-BB")).toBe(8);
  });

  it("avisa sem impedir de guardar", () => {
    expect(maskWarning("nif", "123456789")).toBeNull();
    expect(maskWarning("nif", "123456780")).toContain("não é válido");
    expect(maskWarning("postalCode", "4000")).toContain("7 algarismos");
    expect(maskWarning("phone", "")).toBeNull();
  });
});

describe("colar um contacto", () => {
  it("separa o bloco pelos campos", () => {
    expect(
      parsePastedContact(
        "Oficina Exemplo, Lda\nNIF: 123456789\nTel. 912 345 678\ngeral@exemplo.pt\n4000-123 Porto",
      ),
    ).toEqual({
      name: "Oficina Exemplo, Lda",
      nif: "123456789",
      mobile: "912 345 678",
      email: "geral@exemplo.pt",
      postalCode: "4000-123",
      city: "Porto",
    });
  });

  it("não mexe numa colagem normal", () => {
    expect(parsePastedContact("Ana Silva")).toBeNull();
    expect(parsePastedContact("912345678")).toBeNull();
  });
});
