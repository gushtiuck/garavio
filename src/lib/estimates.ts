export const TIME_ALGORITHM_VERSION = "time-median-v2";
export const PRICE_ALGORITHM_VERSION = "price-median-v2";
export const MIN_RELIABLE_SAMPLES = 5;

export type EstimateReliability = "nenhuma" | "provisoria" | "media" | "alta";

export type VehicleMatch = {
  brand: string | null;
  model: string | null;
  engine: string | null;
  engine_code: string | null;
  fuel: string | null;
  displacement_cc: number | null;
};

export type TimeHistorySample = VehicleMatch & {
  workOrderId: string;
  workOrderNumber: string;
  workOrderServiceId: string;
  completedAt: string;
  minutes: number;
  seconds: number;
};

export type PriceHistorySample = VehicleMatch & {
  workOrderId: string;
  workOrderNumber: string;
  workOrderServiceId: string;
  completedAt: string;
  laborCents: number;
  partsCents: number;
  netCents: number;
};

export type NumericStats = {
  count: number;
  median: number;
  mean: number;
  min: number;
  max: number;
  outliers: number[];
};

export type TimeEstimate = {
  suggestedMinutes: number;
  stats: NumericStats | null;
  sampleCount: number;
  hierarchyLevel: string;
  hierarchyLabel: string;
  reliability: EstimateReliability;
  provisional: boolean;
  algorithmVersion: string;
  samples: TimeHistorySample[];
};

export type PriceEstimate = {
  suggestedLaborCents: number;
  suggestedPartsCents: number;
  suggestedNetCents: number;
  laborStats: NumericStats | null;
  partsStats: NumericStats | null;
  netStats: NumericStats | null;
  sampleCount: number;
  hierarchyLevel: string;
  hierarchyLabel: string;
  reliability: EstimateReliability;
  provisional: boolean;
  algorithmVersion: string;
  samples: PriceHistorySample[];
};

const TIME_LEVELS = [
  { value: "motor", label: "Mesmo serviço e motorização" },
  { value: "modelo", label: "Mesmo serviço e modelo" },
  { value: "marca", label: "Mesmo serviço e marca" },
  { value: "servico", label: "Histórico geral do serviço" },
  { value: "catalogo", label: "Tempo padrão do catálogo" },
] as const;

const PRICE_LEVELS = [
  { value: "completo", label: "Mesmo serviço, marca, modelo e motorização" },
  { value: "modelo", label: "Mesmo serviço, marca e modelo" },
  { value: "marca", label: "Mesmo serviço e marca" },
  { value: "servico", label: "Mesmo serviço, independentemente do veículo" },
  { value: "catalogo", label: "Preço padrão do catálogo" },
] as const;

function normalize(value: string | null | undefined) {
  const trimmed = value?.trim().toLowerCase() ?? "";
  return trimmed.length > 0 ? trimmed : null;
}

export function engineKey(vehicle: VehicleMatch) {
  const code = normalize(vehicle.engine_code);
  if (code) {
    return `code:${code}`;
  }
  const engine = normalize(vehicle.engine);
  const fuel = normalize(vehicle.fuel);
  if (engine && fuel && vehicle.displacement_cc) {
    return `eng:${engine}|${fuel}|${vehicle.displacement_cc}`;
  }
  return null;
}

export function sameBrand(left: VehicleMatch, right: VehicleMatch) {
  const a = normalize(left.brand);
  const b = normalize(right.brand);
  return Boolean(a && b && a === b);
}

export function sameModel(left: VehicleMatch, right: VehicleMatch) {
  return sameBrand(left, right) && normalize(left.model) === normalize(right.model) && Boolean(normalize(left.model));
}

export function sameEngine(left: VehicleMatch, right: VehicleMatch) {
  const a = engineKey(left);
  const b = engineKey(right);
  if (!a || !b || a !== b) {
    return false;
  }
  if (normalize(left.brand) && normalize(right.brand) && !sameBrand(left, right)) {
    return false;
  }
  return true;
}

export function median(values: number[]) {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[middle - 1] + sorted[middle]) / 2;
  }
  return sorted[middle];
}

function percentile(sorted: number[], percentileValue: number) {
  if (sorted.length === 0) {
    return 0;
  }
  const index = (sorted.length - 1) * percentileValue;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) {
    return sorted[lower];
  }
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (index - lower);
}

export function numericStats(values: number[]): NumericStats | null {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((left, right) => left - right);
  const q1 = percentile(sorted, 0.25);
  const q3 = percentile(sorted, 0.75);
  const iqr = q3 - q1;
  const outliers =
    iqr === 0
      ? []
      : values.filter((value) => value < q1 - 1.5 * iqr || value > q3 + 1.5 * iqr);
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  return {
    count: values.length,
    median: median(values) ?? 0,
    mean,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    outliers,
  };
}

export function reliabilityFor(sampleCount: number, required: number): EstimateReliability {
  if (sampleCount <= 0) {
    return "nenhuma";
  }
  if (sampleCount < required) {
    return "provisoria";
  }
  if (sampleCount < required * 2) {
    return "media";
  }
  return "alta";
}

export function reliabilityLabel(value: EstimateReliability) {
  if (value === "alta") return "Alta";
  if (value === "media") return "Média";
  if (value === "provisoria") return "Provisória";
  return "Sem histórico";
}

export function robustMedian(values: number[]) {
  const stats = numericStats(values);
  if (!stats) {
    return null;
  }
  if (stats.outliers.length === 0) {
    return stats.median;
  }
  const kept = values.filter((value) => !stats.outliers.includes(value));
  if (kept.length < 4) {
    return stats.median;
  }
  return median(kept);
}

export function minutesFromSeconds(seconds: number) {
  if (seconds <= 0) {
    return 0;
  }
  return Math.max(1, Math.round(seconds / 60));
}

function timeLevelSamples(
  samples: TimeHistorySample[],
  vehicle: VehicleMatch,
  level: (typeof TIME_LEVELS)[number]["value"],
) {
  if (level === "motor") {
    return samples.filter((sample) => sameEngine(sample, vehicle));
  }
  if (level === "modelo") {
    return samples.filter((sample) => sameModel(sample, vehicle));
  }
  if (level === "marca") {
    return samples.filter((sample) => sameBrand(sample, vehicle));
  }
  return samples;
}

function priceLevelSamples(
  samples: PriceHistorySample[],
  vehicle: VehicleMatch,
  level: (typeof PRICE_LEVELS)[number]["value"],
) {
  if (level === "completo") {
    return samples.filter(
      (sample) => sameEngine(sample, vehicle) && sameModel(sample, vehicle),
    );
  }
  if (level === "modelo") {
    return samples.filter((sample) => sameModel(sample, vehicle));
  }
  if (level === "marca") {
    return samples.filter((sample) => sameBrand(sample, vehicle));
  }
  return samples;
}

export function estimateTime(input: {
  samples: TimeHistorySample[];
  vehicle: VehicleMatch;
  defaultMinutes: number;
}): TimeEstimate {
  for (const level of TIME_LEVELS) {
    if (level.value === "catalogo") {
      break;
    }
    const matched = timeLevelSamples(input.samples, input.vehicle, level.value);
    if (matched.length === 0) {
      continue;
    }
    const stats = numericStats(matched.map((sample) => sample.minutes));
    const sampleCount = matched.length;
    return {
      suggestedMinutes: Math.round(
        robustMedian(matched.map((sample) => sample.minutes)) ?? input.defaultMinutes,
      ),
      stats,
      sampleCount,
      hierarchyLevel: level.value,
      hierarchyLabel: level.label,
      reliability: reliabilityFor(sampleCount, MIN_RELIABLE_SAMPLES),
      provisional: sampleCount < MIN_RELIABLE_SAMPLES,
      algorithmVersion: TIME_ALGORITHM_VERSION,
      samples: matched,
    };
  }

  return {
    suggestedMinutes: input.defaultMinutes,
    stats: null,
    sampleCount: 0,
    hierarchyLevel: "catalogo",
    hierarchyLabel: "Tempo padrão do catálogo",
    reliability: "nenhuma",
    provisional: true,
    algorithmVersion: TIME_ALGORITHM_VERSION,
    samples: [],
  };
}

export function estimatePrice(input: {
  samples: PriceHistorySample[];
  vehicle: VehicleMatch;
  defaultLaborCents: number;
  defaultPartsCents?: number;
  sampleSize: number;
}): PriceEstimate {
  const required = Math.max(1, input.sampleSize);
  let fallback: { level: (typeof PRICE_LEVELS)[number]; samples: PriceHistorySample[] } | null =
    null;

  for (const level of PRICE_LEVELS) {
    if (level.value === "catalogo") {
      break;
    }
    const matched = priceLevelSamples(input.samples, input.vehicle, level.value).sort(
      (left, right) => right.completedAt.localeCompare(left.completedAt),
    );
    if (matched.length === 0) {
      continue;
    }
    if (!fallback) {
      fallback = { level, samples: matched };
    }
    if (matched.length >= required) {
      return priceFromSamples(matched.slice(0, required), level, required, false);
    }
  }

  if (fallback) {
    return priceFromSamples(
      fallback.samples.slice(0, required),
      fallback.level,
      required,
      true,
    );
  }

  const parts = input.defaultPartsCents ?? 0;
  return {
    suggestedLaborCents: input.defaultLaborCents,
    suggestedPartsCents: parts,
    suggestedNetCents: input.defaultLaborCents + parts,
    laborStats: null,
    partsStats: null,
    netStats: null,
    sampleCount: 0,
    hierarchyLevel: "catalogo",
    hierarchyLabel: "Preço padrão do catálogo",
    reliability: "nenhuma",
    provisional: true,
    algorithmVersion: PRICE_ALGORITHM_VERSION,
    samples: [],
  };
}

function priceFromSamples(
  samples: PriceHistorySample[],
  level: (typeof PRICE_LEVELS)[number],
  required: number,
  provisional: boolean,
): PriceEstimate {
  const laborStats = numericStats(samples.map((sample) => sample.laborCents));
  const partsStats = numericStats(samples.map((sample) => sample.partsCents));
  const netStats = numericStats(samples.map((sample) => sample.netCents));
  return {
    suggestedLaborCents: Math.round(
      robustMedian(samples.map((sample) => sample.laborCents)) ?? 0,
    ),
    suggestedPartsCents: Math.round(
      robustMedian(samples.map((sample) => sample.partsCents)) ?? 0,
    ),
    suggestedNetCents: Math.round(
      robustMedian(samples.map((sample) => sample.netCents)) ?? 0,
    ),
    laborStats,
    partsStats,
    netStats,
    sampleCount: samples.length,
    hierarchyLevel: level.value,
    hierarchyLabel: level.label,
    reliability: reliabilityFor(samples.length, required),
    provisional: provisional || samples.length < required,
    algorithmVersion: PRICE_ALGORITHM_VERSION,
    samples,
  };
}
