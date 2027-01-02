"use client";

import { useState } from "react";
import { ActionForm, Field } from "@/components/action-form";
import { addWorkOrderPartAction, addWorkOrderServiceAction } from "@/modules/work-orders/actions";

export type WorkOrderCatalogService = {
  id: string;
  name: string;
  default_duration_minutes: number;
  default_price_cents: number;
};

function euros(cents: number) {
  return (cents / 100).toFixed(2).replace(".", ",");
}

/** Acrescenta um serviço à folha aberta, com ou sem linha do catálogo. */
export function WorkOrderAddServiceForm({
  workOrderId,
  catalog,
}: {
  workOrderId: string;
  catalog: WorkOrderCatalogService[];
}) {
  const [serviceId, setServiceId] = useState("");
  const [description, setDescription] = useState("");
  const [minutes, setMinutes] = useState("");
  const [price, setPrice] = useState("");

  function applyCatalog(id: string) {
    setServiceId(id);
    const service = catalog.find((item) => item.id === id);
    if (!service) return;
    setDescription(service.name);
    setMinutes(String(service.default_duration_minutes));
    setPrice(euros(service.default_price_cents));
  }

  return (
    <ActionForm
      action={addWorkOrderServiceAction}
      submitLabel="Acrescentar serviço"
      doneMessage="Serviço acrescentado à folha."
      onSaved={() => {
        setServiceId("");
        setDescription("");
        setMinutes("");
        setPrice("");
      }}
    >
      <input type="hidden" name="workOrderId" value={workOrderId} />
      <label className="label">
        Serviço do catálogo
        <select
          name="serviceId"
          value={serviceId}
          onChange={(event) => applyCatalog(event.target.value)}
          className="field mt-1"
        >
          <option value="">Sem serviço do catálogo</option>
          {catalog.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
      </label>
      <label className="label">
        Descrição
        <input
          name="description"
          required
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          className="field mt-1"
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="label">
          Tempo previsto (min)
          <input
            name="estimatedMinutes"
            inputMode="numeric"
            value={minutes}
            onChange={(event) => setMinutes(event.target.value)}
            className="field mt-1"
          />
        </label>
        <label className="label">
          Mão de obra (€)
          <input
            name="laborPrice"
            inputMode="decimal"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            className="field mt-1"
          />
        </label>
      </div>
    </ActionForm>
  );
}

export function WorkOrderAddPartForm({ workOrderId }: { workOrderId: string }) {
  return (
    <ActionForm action={addWorkOrderPartAction} submitLabel="Adicionar peça" doneMessage="Peça adicionada.">
      <input type="hidden" name="workOrderId" value={workOrderId} />
      <Field label="Descrição" name="description" required />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Quantidade" name="quantity" defaultValue="1" />
        <Field label="Preço unitário (€)" name="unitPrice" required />
        <Field label="IVA (%)" name="vatRate" defaultValue="23" />
      </div>
    </ActionForm>
  );
}
