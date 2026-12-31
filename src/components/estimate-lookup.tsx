"use client";

import { useState } from "react";
import { formatEuros } from "@/lib/money";

type Option = { id: string; name: string };
type VehicleOption = {
  id: string;
  plate: string;
  brand: string | null;
  model: string | null;
};

type Suggestion = {
  service: { name: string };
  sampleSize: number;
  time: {
    suggestedMinutes: number;
    sampleCount: number;
    hierarchyLabel: string;
    reliabilityLabel: string;
    provisional: boolean;
    stats: {
      median: number;
      mean: number;
      min: number;
      max: number;
      outliers: number[];
    } | null;
    samples: Array<{ workOrderNumber: string; minutes: number }>;
  };
  price: {
    suggestedLaborCents: number;
    suggestedPartsCents: number;
    suggestedNetCents: number;
    sampleCount: number;
    hierarchyLabel: string;
    reliabilityLabel: string;
    provisional: boolean;
    samples: Array<{
      workOrderNumber: string;
      laborCents: number;
      partsCents: number;
      netCents: number;
    }>;
  };
};

export function EstimateLookup({
  services,
  vehicles,
}: {
  services: Option[];
  vehicles: VehicleOption[];
}) {
  const [serviceId, setServiceId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);
  const [pending, setPending] = useState(false);

  async function load() {
    if (!serviceId) {
      setError("Escolha o serviço.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const params = new URLSearchParams({ serviceId });
      if (vehicleId) {
        params.set("vehicleId", vehicleId);
      }
      const response = await fetch(`/api/estimativas?${params.toString()}`);
      const data = await response.json();
      if (!response.ok) {
        setSuggestion(null);
        setError(data.error ?? "Não foi possível calcular a estimativa.");
        return;
      }
      setSuggestion(data);
    } catch {
      setSuggestion(null);
      setError("Não foi possível calcular a estimativa.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-4">
      <label className="block text-sm font-medium text-slate-700">
        Serviço
        <select
          value={serviceId}
          onChange={(event) => setServiceId(event.target.value)}
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        >
          <option value="">Escolher serviço</option>
          {services.map((service) => (
            <option key={service.id} value={service.id}>
              {service.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block text-sm font-medium text-slate-700">
        Veículo
        <select
          value={vehicleId}
          onChange={(event) => setVehicleId(event.target.value)}
          className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2.5"
        >
          <option value="">Sem veículo específico</option>
          {vehicles.map((vehicle) => (
            <option key={vehicle.id} value={vehicle.id}>
              {vehicle.plate}
              {vehicle.brand || vehicle.model
                ? ` · ${[vehicle.brand, vehicle.model].filter(Boolean).join(" ")}`
                : ""}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={load}
        disabled={pending}
        className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
      >
        {pending ? "A calcular..." : "Calcular estimativa"}
      </button>
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      {suggestion ? (
        <div className="space-y-4">
          <article className="rounded-2xl border border-slate-200 p-3">
            <h3 className="font-semibold">Tempo</h3>
            <p className="mt-1 text-sm text-slate-600">
              Sugestão {suggestion.time.suggestedMinutes} min ·{" "}
              {suggestion.time.hierarchyLabel} · fiabilidade{" "}
              {suggestion.time.reliabilityLabel}
              {suggestion.time.provisional ? " · provisória" : ""}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              Amostras {suggestion.time.sampleCount}
              {suggestion.time.stats
                ? ` · mediana ${suggestion.time.stats.median} · média ${suggestion.time.stats.mean.toFixed(1)} · mín ${suggestion.time.stats.min} · máx ${suggestion.time.stats.max}`
                : ""}
            </p>
            {suggestion.time.stats && suggestion.time.stats.outliers.length > 0 ? (
              <p className="mt-1 text-sm text-amber-700">
                Valores atípicos assinalados no histórico:{" "}
                {suggestion.time.stats.outliers.join(", ")} min. A sugestão
                usa a mediana sem esses valores quando restam pelo menos 4 amostras.
              </p>
            ) : null}
            <ul className="mt-2 divide-y divide-slate-100 text-sm text-slate-600">
              {suggestion.time.samples.length === 0 ? (
                <li className="py-2">Sem execuções concluídas neste nível.</li>
              ) : (
                suggestion.time.samples.map((sample) => (
                  <li key={`${sample.workOrderNumber}-${sample.minutes}`} className="py-2">
                    {sample.workOrderNumber} · {sample.minutes} min
                  </li>
                ))
              )}
            </ul>
          </article>
          <article className="rounded-2xl border border-slate-200 p-3">
            <h3 className="font-semibold">Preço</h3>
            <p className="mt-1 text-sm text-slate-600">
              Mão de obra {formatEuros(suggestion.price.suggestedLaborCents)} · peças{" "}
              {formatEuros(suggestion.price.suggestedPartsCents)} · total s/ IVA{" "}
              {formatEuros(suggestion.price.suggestedNetCents)}
            </p>
            <p className="mt-1 text-sm text-slate-600">
              {suggestion.price.hierarchyLabel} · fiabilidade{" "}
              {suggestion.price.reliabilityLabel} · amostras {suggestion.price.sampleCount}{" "}
              de {suggestion.sampleSize}
              {suggestion.price.provisional ? " · provisória" : ""}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              O catálogo não é atualizado automaticamente. O operador pode sempre ajustar
              os valores no orçamento.
            </p>
            <ul className="mt-2 divide-y divide-slate-100 text-sm text-slate-600">
              {suggestion.price.samples.length === 0 ? (
                <li className="py-2">Sem execuções concluídas neste nível.</li>
              ) : (
                suggestion.price.samples.map((sample) => (
                  <li
                    key={`${sample.workOrderNumber}-${sample.netCents}`}
                    className="py-2"
                  >
                    {sample.workOrderNumber} · mão de obra {formatEuros(sample.laborCents)} ·
                    peças {formatEuros(sample.partsCents)}
                  </li>
                ))
              )}
            </ul>
          </article>
        </div>
      ) : null}
    </div>
  );
}
