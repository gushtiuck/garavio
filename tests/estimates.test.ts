import { describe, expect, it } from "vitest";
import {
  engineKey,
  estimatePrice,
  estimateTime,
  median,
  minutesFromSeconds,
  numericStats,
  sameEngine,
} from "@/lib/estimates";

const vehicle = {
  brand: "Renault",
  model: "Clio",
  engine: "1.5 dCi",
  engine_code: "K9K",
  fuel: "gasoleo",
  displacement_cc: 1461,
};

const otherEngine = {
  ...vehicle,
  engine: "0.9 TCe",
  engine_code: "H4B",
  fuel: "gasolina",
  displacement_cc: 898,
};

function timeSample(
  minutes: number,
  match: typeof vehicle,
  number = "FO-00001",
) {
  return {
    ...match,
    workOrderId: number,
    workOrderNumber: number,
    workOrderServiceId: number,
    completedAt: "2026-12-31T12:00:00.000Z",
    minutes,
    seconds: minutes * 60,
  };
}

function priceSample(
  laborCents: number,
  partsCents: number,
  match: typeof vehicle,
  number = "FO-00001",
  completedAt = "2026-12-31T12:00:00.000Z",
) {
  return {
    ...match,
    workOrderId: number,
    workOrderNumber: number,
    workOrderServiceId: number,
    completedAt,
    laborCents,
    partsCents,
    netCents: laborCents + partsCents,
  };
}

describe("estimativas", () => {
  it("calcula a mediana ímpar e par", () => {
    expect(median([10, 30, 20])).toBe(20);
    expect(median([10, 20, 30, 40])).toBe(25);
  });

  it("converte segundos reais em minutos de aprendizagem", () => {
    expect(minutesFromSeconds(11)).toBe(1);
    expect(minutesFromSeconds(0)).toBe(0);
  });

  it("assinala valores atípicos sem os retirar da mediana", () => {
    const stats = numericStats([60, 62, 61, 59, 180]);
    expect(stats?.median).toBe(61);
    expect(stats?.outliers).toContain(180);
    expect(stats?.count).toBe(5);
  });

  it("retira valores atípicos da sugestão quando restam amostras suficientes", () => {
    const estimate = estimateTime({
      samples: [
        timeSample(20, vehicle, "FO-1"),
        timeSample(22, vehicle, "FO-2"),
        timeSample(24, vehicle, "FO-3"),
        timeSample(26, vehicle, "FO-4"),
        timeSample(200, vehicle, "FO-5"),
      ],
      vehicle,
      defaultMinutes: 90,
    });
    expect(estimate.stats?.outliers).toContain(200);
    expect(estimate.suggestedMinutes).toBe(23);
  });

  it("prefere o histórico da motorização quando existe", () => {
    const estimate = estimateTime({
      samples: [
        timeSample(80, vehicle, "FO-1"),
        timeSample(90, vehicle, "FO-2"),
        timeSample(40, otherEngine, "FO-3"),
      ],
      vehicle,
      defaultMinutes: 90,
    });
    expect(estimate.hierarchyLevel).toBe("motor");
    expect(estimate.suggestedMinutes).toBe(85);
    expect(estimate.sampleCount).toBe(2);
    expect(estimate.provisional).toBe(true);
  });

  it("usa o tempo de catálogo quando ainda não há histórico", () => {
    const estimate = estimateTime({
      samples: [],
      vehicle,
      defaultMinutes: 90,
    });
    expect(estimate.hierarchyLevel).toBe("catalogo");
    expect(estimate.suggestedMinutes).toBe(90);
    expect(estimate.provisional).toBe(true);
  });

  it("escolhe o nível de preço com amostras suficientes e ignora execuções mais antigas", () => {
    const samples = [
      priceSample(8500, 0, vehicle, "FO-5", "2026-12-30T12:00:00.000Z"),
      priceSample(9000, 1000, vehicle, "FO-4", "2026-12-29T12:00:00.000Z"),
      priceSample(8000, 0, vehicle, "FO-3", "2026-12-28T12:00:00.000Z"),
      priceSample(8800, 500, vehicle, "FO-2", "2026-12-27T12:00:00.000Z"),
      priceSample(8200, 0, vehicle, "FO-1", "2026-12-26T12:00:00.000Z"),
      priceSample(7000, 0, vehicle, "FO-0", "2026-12-20T12:00:00.000Z"),
    ];
    const estimate = estimatePrice({
      samples,
      vehicle,
      defaultLaborCents: 8500,
      sampleSize: 5,
    });
    expect(estimate.hierarchyLevel).toBe("completo");
    expect(estimate.provisional).toBe(false);
    expect(estimate.sampleCount).toBe(5);
    expect(estimate.suggestedLaborCents).toBe(8500);
  });

  it("identifica a motorização pelo código do motor", () => {
    expect(engineKey(vehicle)).toBe("code:k9k");
    expect(sameEngine(vehicle, { ...vehicle, engine_code: "k9k" })).toBe(true);
    expect(sameEngine(vehicle, otherEngine)).toBe(false);
  });
});
