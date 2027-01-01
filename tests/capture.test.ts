import { describe, expect, it } from "vitest";
import {
  cleanText,
  normalizePhone,
  parseDate,
  sanitizeExtraction,
  sniffMime,
  validateField,
} from "@/lib/capture";
import { matchCatalogService } from "@/lib/capture-lines";
import {
  confirmationPending,
  missingFields,
  resolveCustomer,
  resolveVehicle,
  type CustomerCandidate,
  type VehicleCandidate,
} from "@/lib/capture-match";
import { parseCaptureText, parseLine } from "@/lib/capture-text";
import { checkVin, repairVin } from "@/lib/vin";

const NOW = new Date("2027-01-01T12:00:00Z");

describe("VIN", () => {
  it("prova o dígito de controlo e só o exige na América do Norte", () => {
    expect(checkVin("1M8GDM9AXKP042788").checkDigit).toBe("valido");
    expect(checkVin("1M8GDM9A1KP042788").checkDigit).toBe("invalido");
    expect(checkVin("WVWZZZ1JZXW000001")).toMatchObject({
      validStructure: true,
      checkDigit: "nao_aplicavel",
    });
  });

  it("recusa comprimento errado e letras proibidas", () => {
    expect(checkVin("WVWZZZ1JZXW00001").validStructure).toBe(false);
    expect(checkVin("WVWZZZ1JZXW00000O").validStructure).toBe(false);
    expect(repairVin("WVWZZZIJZXWOOOOQ1")).toBe("WVWZZZ1JZXW000001");
  });
});

describe("validação dos campos lidos", () => {
  it("normaliza matrículas portuguesas e bloqueia as inválidas", () => {
    expect(validateField("plate", "aa 12 bb")).toEqual({
      value: "AA-12-BB",
      issue: null,
      blocking: false,
    });
    expect(validateField("plate", "AAA-123").blocking).toBe(true);
  });

  it("bloqueia NIF inválido, mas deixa confirmar um VIN duvidoso", () => {
    expect(validateField("nif", "123 456 789")).toMatchObject({ value: "123456789", issue: null });
    expect(validateField("nif", "123456780").blocking).toBe(true);
    expect(validateField("vin", "1M8GDM9A1KP042788")).toMatchObject({ blocking: false });
    expect(validateField("vin", "1M8GDM9A1KP042788").issue).toBeTruthy();
  });

  it("lê quilómetros, telefones e datas em formato português", () => {
    expect(validateField("mileage", "123.456 km").value).toBe("123456");
    expect(normalizePhone("+351 912 345 678")).toBe("912345678");
    expect(validateField("phone", "+34 600 111 222").value).toBe("+34600111222");
    expect(parseDate("31/12/26")).toBe("2026-12-31");
    expect(parseDate("31/02/2026")).toBeNull();
    expect(validateField("date", "2027-02-01", NOW).issue).toBeTruthy();
  });

  it("limpa marcação e caracteres invisíveis do texto extraído", () => {
    expect(cleanText("<b>Ana\u202e\u0000 Costa</b>")).not.toMatch(/[<>\u202e\u0000]/);
    expect(cleanText("x".repeat(500), 10)).toHaveLength(10);
  });

  it("aceita qualquer resposta da leitura sem rebentar", () => {
    const result = sanitizeExtraction({
      documentType: "inventado",
      vehicle: { plate: { value: { mau: true }, confidence: "9" } },
      services: [
        { description: "Óleo", quantity: -3, confidence: 0.99 },
        { description: "", quantity: 1 },
      ],
    });
    expect(result.documentType).toBe("desconhecido");
    expect(result.vehicle.plate.value).toBeNull();
    // Uma quantidade impossível passa a 1, mas tem de ser confirmada.
    expect(result.services).toEqual([
      { description: "Óleo", quantity: 1, unitPrice: null, confidence: 0 },
    ]);
  });

  it("decide o tipo do ficheiro pelo conteúdo", () => {
    expect(sniffMime(Buffer.from("%PDF-1.7"))).toBe("application/pdf");
    expect(sniffMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffMime(Buffer.from("<svg onload=alert(1)>"))).toBeNull();
  });
});

describe("leitura por regras", () => {
  it("lê uma folha de obra com serviços e peças", () => {
    const read = sanitizeExtraction(
      parseCaptureText(`FOLHA DE OBRA
Data: 15/12/2026
Cliente: Ana Costa
NIF: 123456789
Telemóvel: 912 345 678
Matrícula: AA-12-BB
Km: 123.456
Queixas: Faz barulho a travar
Serviços
Mudança de óleo e filtro 45,00 €
Peças
2 x Pastilhas de travão 30,50 €
Observações: Cliente espera
Total 106,00 €`),
    );
    expect(read.documentType).toBe("folha_obra");
    expect(read.vehicle.plate.value).toBe("AA-12-BB");
    expect(read.vehicle.mileage.value).toBe("123456");
    expect(read.customer).toMatchObject({
      name: { value: "Ana Costa" },
      nif: { value: "123456789" },
      phone: { value: "912345678" },
    });
    expect(read.order.date.value).toBe("2026-12-15");
    expect(read.order.complaints.value).toBe("Faz barulho a travar");
    expect(read.services).toMatchObject([
      { description: "Mudança de óleo e filtro", quantity: 1, unitPrice: 45 },
    ]);
    expect(read.parts).toMatchObject([
      { description: "Pastilhas de travão", quantity: 2, unitPrice: 30.5 },
    ]);
  });

  it("lê os códigos do DUA", () => {
    const read = sanitizeExtraction(
      parseCaptureText(`CERTIFICADO DE MATRÍCULA
Documento Único Automóvel
A AA-12-BB
B 2019-03-05
C.1.1 COSTA
C.1.2 ANA
D.1 RENAULT
D.3 CLIO
E WVWZZZ1JZXW000001
P.3 GASOLEO`),
    );
    expect(read.documentType).toBe("dua");
    expect(read.vehicle).toMatchObject({
      plate: { value: "AA-12-BB" },
      vin: { value: "WVWZZZ1JZXW000001" },
      brand: { value: "RENAULT" },
      model: { value: "CLIO" },
      year: { value: "2019" },
      fuel: { value: "GASOLEO" },
    });
    expect(read.customer.name.value).toBe("ANA COSTA");
  });

  it("não troca a medida de um pneu por uma quantidade", () => {
    expect(parseLine("205/55 R16 pneu")).toMatchObject({
      description: "205/55 R16 pneu",
      quantity: 1,
    });
    expect(parseLine("Óleo 5W30 x4")).toMatchObject({ description: "Óleo 5W30", quantity: 4 });
  });
});

describe("linhas da folha e catálogo", () => {
  const catalog = [
    { id: "oleo", code: "OLEO", name: "Mudança de óleo" },
    { id: "trav-f", code: "TRF", name: "Travões dianteiros" },
    { id: "trav-t", code: "TRT", name: "Travões traseiros" },
  ];

  it("reconhece o serviço escrito de outra forma", () => {
    expect(matchCatalogService("troca oleo", catalog)).toMatchObject({
      serviceId: "oleo",
      certain: true,
    });
    expect(matchCatalogService("trt", catalog)).toMatchObject({ serviceId: "trav-t", certain: true });
  });

  it("não dá como certo um serviço ambíguo nem inventa um", () => {
    expect(matchCatalogService("travões", catalog)?.certain).toBe(false);
    expect(matchCatalogService("lavagem de estofos", catalog)).toBeNull();
  });
});

const customer = (
  id: string,
  matchedBy: CustomerCandidate["matchedBy"],
  values: Partial<CustomerCandidate["values"]>,
): CustomerCandidate => ({
  id,
  matchedBy,
  values: {
    name: null, nif: null, phone: null, email: null,
    address: null, postalCode: null, city: null, ...values,
  },
});
const vehicle = (
  id: string,
  matchedBy: VehicleCandidate["matchedBy"],
  values: Partial<VehicleCandidate["values"]>,
): VehicleCandidate => ({
  id,
  matchedBy,
  ownerId: null,
  ownerName: null,
  openOrders: [],
  values: {
    plate: null, vin: null, brand: null, model: null,
    year: null, fuel: null, mileage: null, ...values,
  },
});

describe("escolha da ficha", () => {
  it("associa o veículo pela matrícula ou pelo VIN", () => {
    const found = vehicle("v1", ["plate"], { plate: "AA-12-BB" });
    expect(resolveVehicle({ plate: "AA-12-BB" }, [found])).toMatchObject({
      status: "existente",
      selectedId: "v1",
    });
    expect(resolveVehicle({ plate: "AA-12-BB" }, []).status).toBe("novo");
  });

  it("não escolhe sozinho quando a matrícula e o VIN não concordam", () => {
    const draft = { plate: "AA-12-BB", vin: "WVWZZZ1JZXW000001" };
    expect(
      resolveVehicle(draft, [
        vehicle("v1", ["plate"], { plate: "AA-12-BB" }),
        vehicle("v2", ["vin"], { vin: draft.vin }),
      ]).status,
    ).toBe("conflito");
    expect(
      resolveVehicle(draft, [vehicle("v1", ["plate"], { vin: "WVWZZZ1JZXW000002" })]).status,
    ).toBe("conflito");
  });

  it("o NIF decide; um contacto com outro nome é conflito", () => {
    expect(
      resolveCustomer({ nif: "123456789", phone: "912345678" }, [
        customer("c1", ["nif"], { name: "Ana" }),
        customer("c2", ["phone"], { name: "Rui" }),
      ]).selectedId,
    ).toBe("c1");
    expect(
      resolveCustomer({ name: "Ana Costa", phone: "912345678" }, [
        customer("c2", ["phone"], { name: "Rui Costa" }),
      ]).status,
    ).toBe("conflito");
  });

  it("completa só o que falta na ficha", () => {
    expect(
      missingFields(
        { name: "Outra", email: "a@b.pt", city: null },
        customer("c1", [], { name: "Ana" }).values,
      ),
    ).toEqual(["email"]);
  });
});

describe("revisão por exceção", () => {
  const extraction = sanitizeExtraction({
    vehicle: {
      plate: { value: "AA-12-BB", confidence: 0.95 },
      brand: { value: "Renault", confidence: 0.4 },
      mileage: { value: "90000", confidence: 0.95 },
    },
  });
  const draft = { plate: "AA-12-BB", brand: "Renault", mileage: "90000" };
  const pending = (
    change: Partial<Parameters<typeof confirmationPending>[0]> = {},
  ) =>
    confirmationPending({
      extraction,
      reviewed: new Set(),
      vehicle: { draft, record: null, fillMissing: false },
      customer: null,
      order: null,
      ...change,
    }).map((item) => item.key);

  it("só pede o que foi lido com pouca certeza", () => {
    expect(pending()).toEqual(["vehicle.brand"]);
    expect(pending({ reviewed: new Set(["vehicle.brand"]) })).toEqual([]);
    // O que o operador escreveu não precisa de ser confirmado outra vez.
    expect(
      pending({ vehicle: { draft: { ...draft, brand: "Dacia" }, record: null, fillMissing: false } }),
    ).toEqual([]);
  });

  it("avisa quando os quilómetros andam para trás", () => {
    const record = vehicle("v1", ["plate"], { plate: "AA-12-BB", mileage: "120000" }).values;
    expect(
      pending({ vehicle: { draft, record, fillMissing: false }, order: { status: "recebida" } }),
    ).toEqual(["vehicle.mileage"]);
  });

  it("um valor inválido não se ultrapassa com uma confirmação", () => {
    expect(
      pending({
        vehicle: { draft: { plate: "XX" }, record: null, fillMissing: false },
        reviewed: new Set(["vehicle.plate"]),
      }),
    ).toEqual(["vehicle.plate"]);
  });
});
