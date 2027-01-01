import { describe, expect, it } from "vitest";
import { PERMISSIONS, ROLE_PERMISSIONS } from "@/lib/permissions";
import { unifyVehicleHistory } from "@/lib/vehicle-history";
import {
  splitVehiclePhotos,
  vehiclePhotoToPromote,
} from "@/lib/vehicle-photos";
import { resolveVehicleTab, visibleVehicleTabs } from "@/lib/vehicle-tabs";

describe("separadores da ficha do veículo", () => {
  it("mostra os separadores da ficha a quem gere a oficina", () => {
    expect(
      visibleVehicleTabs(ROLE_PERMISSIONS.ADMINISTRADOR!).map((tab) => tab.id),
    ).toEqual([
      "dados",
      "proprietario",
      "historico",
      "anexos",
      "funcoes",
      "reparacoes",
    ]);
  });

  it("esconde proprietário, funções e reparações sem permissão", () => {
    const readOnly = [PERMISSIONS.VEHICLES_READ];
    expect(visibleVehicleTabs(readOnly).map((tab) => tab.id)).toEqual([
      "dados",
      "historico",
      "anexos",
    ]);
    expect(resolveVehicleTab("fotografias", readOnly)).toBe("anexos");
    expect(resolveVehicleTab("proprietario", readOnly)).toBe("dados");
    expect(resolveVehicleTab("funcoes", readOnly)).toBe("dados");
    expect(resolveVehicleTab("reparacoes", readOnly)).toBe("dados");
    expect(resolveVehicleTab("xpto", readOnly)).toBe("dados");
    expect(resolveVehicleTab(undefined, readOnly)).toBe("dados");
  });

  it("abre funções a quem pode criar marcações mesmo sem receção", () => {
    const appointments = [
      PERMISSIONS.VEHICLES_READ,
      PERMISSIONS.APPOINTMENTS_WRITE,
    ];
    expect(visibleVehicleTabs(appointments).map((tab) => tab.id)).toContain(
      "funcoes",
    );
    expect(resolveVehicleTab("funcoes", appointments)).toBe("funcoes");
  });
});

describe("histórico unificado do veículo", () => {
  it("junta proprietários, matrículas e quilometragem por data", () => {
    const events = unifyVehicleHistory({
      owners: [
        {
          customer_id: "c1",
          customer_name: "Ana",
          started_at: new Date("2026-04-30T14:08:00.000Z"),
          ended_at: null,
        },
      ],
      plates: [
        {
          plate: "00-72-TH",
          started_at: new Date("2026-04-30T14:08:00.000Z"),
          ended_at: null,
        },
      ],
      mileage: [
        {
          mileage: 283979,
          recorded_at: new Date("2026-09-18T12:45:00.000Z"),
        },
      ],
    });
    expect(events.map((event) => event.kind)).toEqual([
      "quilometragem",
      "proprietario",
      "matricula",
    ]);
    expect(events[0]?.detail).toContain("283979 km");
  });
});

describe("fotografias do veículo", () => {
  it("escolhe a foto principal e deixa o resto nos anexos", () => {
    const photos = [
      { id: "doc", mime_type: "application/pdf", kind: "documento" },
      { id: "old", mime_type: "image/jpeg", kind: "identificacao" },
      { id: "main", mime_type: "image/jpeg", kind: "principal" },
    ];
    const split = splitVehiclePhotos(photos);
    expect(split.primary?.id).toBe("main");
    expect(split.attachments.map((photo) => photo.id)).toEqual(["doc", "old"]);
  });

  it("usa a imagem mais recente quando ainda não há foto principal marcada", () => {
    const photos = [
      { id: "recente", mime_type: "image/jpeg", kind: "identificacao" },
      { id: "pdf", mime_type: "application/pdf", kind: "documento" },
    ];
    const split = splitVehiclePhotos(photos);
    expect(split.primary?.id).toBe("recente");
    expect(split.attachments.map((photo) => photo.id)).toEqual(["pdf"]);
  });

  it("promove a fotografia da viatura guardada como documento", () => {
    const photos = [
      { id: "peugeot", mime_type: "image/png", kind: "documento" },
    ];
    const split = splitVehiclePhotos(photos);
    expect(split.primary?.id).toBe("peugeot");
    expect(split.attachments).toEqual([]);
    expect(vehiclePhotoToPromote(photos)?.id).toBe("peugeot");
  });
});
