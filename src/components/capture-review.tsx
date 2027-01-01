"use client";

import { Check, CircleAlert, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import {
  CUSTOMER_FIELDS,
  ORDER_FIELDS,
  REVIEW_THRESHOLD,
  VEHICLE_FIELDS,
  type CaptureExtraction,
  type CustomerFieldKey,
  type OrderFieldKey,
  type VehicleFieldKey,
} from "@/lib/capture";
import {
  confirmationPending,
  missingFields,
  resolveCustomer,
  resolveVehicle,
  type CustomerCandidate,
  type Draft,
  type PendingField,
  type Resolution,
  type VehicleCandidate,
} from "@/lib/capture-match";
import { clientErrorMessage } from "@/lib/client-errors";
import { confirmCaptureAction, findMatchesAction } from "@/modules/capture/actions";

type Choice = { mode: "novo" | "existente" | "nenhum"; id: string | null };
type Matches = { customers: CustomerCandidate[]; vehicles: VehicleCandidate[] };
export type CatalogOption = { id: string; name: string; price: string };
type Line = {
  key: number;
  serviceId: string;
  description: string;
  quantity: string;
  unitPrice: string;
  vatRate: string;
  /** Leitura ou correspondência pouco segura, ainda por confirmar. */
  unsure: boolean;
};
export type InitialLine = Omit<Line, "key">;

const INPUT = "mt-1 w-full rounded-xl border px-3 py-2.5 text-base";
const SECONDARY =
  "rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700";
const MATCH_LABELS: Record<string, string> = {
  nif: "mesmo NIF",
  email: "mesmo email",
  phone: "mesmo telefone",
  owner: "proprietário atual",
  plate: "mesma matrícula",
  vin: "mesmo VIN",
  old_plate: "matrícula antiga",
};

function valuesOf<K extends string>(
  fields: readonly { key: K }[],
  read: Record<K, { value: string | null }>,
) {
  return Object.fromEntries(
    fields.map(({ key }) => [key, read[key].value ?? ""]),
  ) as Record<K, string>;
}

function hasValues(draft: Draft<string>) {
  return Object.values(draft).some((value) => value?.trim());
}

/** Sem decisão possível fica null: é o operador que escolhe. */
function choiceFrom(resolution: Resolution, draft: Draft<string>): Choice | null {
  if (resolution.status === "conflito") return null;
  if (resolution.status === "existente") {
    return { mode: "existente", id: resolution.selectedId };
  }
  return { mode: hasValues(draft) ? "novo" : "nenhum", id: null };
}

function searchKeys(vehicle: Draft<VehicleFieldKey>, customer: Draft<CustomerFieldKey>) {
  return [vehicle.plate, vehicle.vin, customer.nif, customer.phone, customer.email].join("|");
}

function decimal(value: string) {
  return Number(value.trim().replace(",", "."));
}

export function CaptureReview({
  captureId,
  extraction,
  initialMatches,
  initialServices,
  initialParts,
  catalog,
  today,
  startsWithOrder,
  canOpenOrder,
}: {
  captureId: string;
  extraction: CaptureExtraction;
  initialMatches: Matches;
  initialServices: InitialLine[];
  initialParts: InitialLine[];
  catalog: CatalogOption[];
  today: string;
  startsWithOrder: boolean;
  canOpenOrder: boolean;
}) {
  const router = useRouter();
  const nextKey = useRef(1000);
  const lookup = useRef(0);
  const sending = useRef(false);
  const [vehicleDraft, setVehicleDraft] = useState(() =>
    valuesOf(VEHICLE_FIELDS, extraction.vehicle),
  );
  const [customerDraft, setCustomerDraft] = useState(() =>
    valuesOf(CUSTOMER_FIELDS, extraction.customer),
  );
  const [orderDraft, setOrderDraft] = useState(() => {
    const draft = valuesOf(ORDER_FIELDS, extraction.order);
    return {
      ...draft,
      date: draft.date || today,
      status: draft.status || (extraction.vehicle.mileage.value ? "recebida" : "aberta"),
    };
  });
  const [matches, setMatches] = useState(initialMatches);
  const [vehicleChoice, setVehicleChoice] = useState<Choice | null>(() =>
    choiceFrom(resolveVehicle(vehicleDraft, initialMatches.vehicles), vehicleDraft),
  );
  const [customerChoice, setCustomerChoice] = useState<Choice | null>(() =>
    choiceFrom(resolveCustomer(customerDraft, initialMatches.customers), customerDraft),
  );
  const [fillVehicle, setFillVehicle] = useState(false);
  const [fillCustomer, setFillCustomer] = useState(false);
  const [changeOwner, setChangeOwner] = useState(false);
  const [withOrder, setWithOrder] = useState(startsWithOrder && canOpenOrder);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [services, setServices] = useState<Line[]>(() =>
    initialServices.map((line, key) => ({ ...line, key })),
  );
  const [parts, setParts] = useState<Line[]>(() =>
    initialParts.map((line, key) => ({ ...line, key: key + 500 })),
  );
  const [reviewed, setReviewed] = useState<ReadonlySet<string>>(new Set());
  const [showEmpty, setShowEmpty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repeatedOrder, setRepeatedOrder] = useState<{ id: string; number: string } | null>(null);

  const vehicle = matches.vehicles.find((item) => item.id === vehicleChoice?.id) ?? null;
  const customer = matches.customers.find((item) => item.id === customerChoice?.id) ?? null;
  // Numa ficha que já existe só se mostra o que a identifica e o que vai ser gravado.
  const missingVehicle = vehicle ? missingFields(vehicleDraft, vehicle.values) : [];
  const missingCustomer = customer ? missingFields(customerDraft, customer.values) : [];
  const openOrders = vehicle?.openOrders ?? [];
  const orderMode = !withOrder
    ? "nenhuma"
    : openOrders.length === 0 || orderId === "nova"
      ? "nova"
      : orderId
        ? "existente"
        : null;
  const ownerConflict =
    vehicle?.ownerId &&
    customerChoice &&
    customerChoice.mode !== "nenhum" &&
    customerChoice.id !== vehicle.ownerId;

  const searched = useRef(searchKeys(vehicleDraft, customerDraft));

  const pending = confirmationPending({
    extraction,
    reviewed,
    vehicle:
      vehicleChoice?.mode === "nenhum"
        ? null
        : { draft: vehicleDraft, record: vehicle?.values ?? null, fillMissing: fillVehicle },
    customer:
      customerChoice?.mode === "nenhum"
        ? null
        : { draft: customerDraft, record: customer?.values ?? null, fillMissing: fillCustomer },
    order: orderMode === "nova" ? orderDraft : null,
  });
  const unsureLines =
    orderMode === "nova" ? [...services, ...parts].filter((line) => line.unsure).length : 0;
  const confirmable = pending.filter((item) => !item.blocking);

  const problems: string[] = [];
  if (!vehicleChoice) problems.push("Escolha o veículo.");
  if (!customerChoice) problems.push("Escolha o cliente.");
  if (vehicleChoice?.mode === "nenhum" && customerChoice?.mode === "nenhum") {
    problems.push("Indique o cliente ou o veículo a que pertence o documento.");
  }
  if (vehicleChoice?.mode === "novo" && !vehicleDraft.plate.trim()) {
    problems.push("Indique a matrícula.");
  }
  if (customerChoice?.mode === "novo" && !customerDraft.name.trim()) {
    problems.push("Indique o nome do cliente.");
  }
  if (ownerConflict && !changeOwner) problems.push("Decida quem é o proprietário.");
  if (orderMode === null) problems.push("Escolha a folha de obra.");
  if (orderMode === "nova") {
    if (vehicleChoice?.mode === "nenhum" || customerChoice?.mode === "nenhum") {
      problems.push("A folha de obra precisa de cliente e de veículo.");
    }
    if (services.length === 0) problems.push("Acrescente pelo menos um serviço.");
    if (orderDraft.status === "recebida" && !vehicleDraft.mileage.trim()) {
      problems.push("Indique os quilómetros para dar entrada do veículo.");
    }
    for (const line of [...services, ...parts]) {
      const price = line.unitPrice.trim() ? decimal(line.unitPrice) : 0;
      if (!line.description.trim() || !(decimal(line.quantity) > 0) || !(price >= 0)) {
        problems.push("Complete a descrição, a quantidade e o preço de todas as linhas.");
        break;
      }
    }
    for (const line of parts) {
      if (![0, 6, 13, 23].includes(decimal(line.vatRate))) {
        problems.push("Indique o IVA de todas as peças.");
        break;
      }
    }
  }
  const waiting = pending.length + unsureLines;

  function adopt(next: Matches, vehicleNow: Draft<VehicleFieldKey>, customerNow: Draft<CustomerFieldKey>) {
    const known = new Set([...matches.vehicles, ...matches.customers].map((item) => item.id));
    const keep = (choice: Choice | null, candidates: { id: string }[]) =>
      // Mantém a decisão do operador, a não ser que tenha aparecido uma ficha nova.
      choice !== null &&
      candidates.every((item) => known.has(item.id)) &&
      (choice.mode !== "existente" || candidates.some((item) => item.id === choice.id));
    setMatches(next);
    setVehicleChoice((choice) =>
      keep(choice, next.vehicles)
        ? choice
        : choiceFrom(resolveVehicle(vehicleNow, next.vehicles), vehicleNow),
    );
    setCustomerChoice((choice) =>
      keep(choice, next.customers)
        ? choice
        : choiceFrom(resolveCustomer(customerNow, next.customers), customerNow),
    );
    setOrderId(null);
    setChangeOwner(false);
  }

  async function search(vehicleNow = vehicleDraft, customerNow = customerDraft) {
    const keys = searchKeys(vehicleNow, customerNow);
    // Sair de um campo sem o mudar não pode desfazer as escolhas já feitas.
    if (keys === searched.current) return;
    searched.current = keys;
    const request = ++lookup.current;
    try {
      const next = await findMatchesAction(vehicleNow, customerNow);
      if (request === lookup.current) adopt(next, vehicleNow, customerNow);
    } catch {
      // Ao gravar, o servidor volta a procurar fichas repetidas.
    }
  }

  function review(keys: string[]) {
    setReviewed((current) => new Set([...current, ...keys]));
  }

  function confirmAll() {
    review(confirmable.map((item) => item.key));
    const sure = (line: Line) => ({ ...line, unsure: false });
    setServices((lines) => lines.map(sure));
    setParts((lines) => lines.map(sure));
  }

  async function save(allowRepeat = false) {
    if (sending.current || !vehicleChoice || !customerChoice || !orderMode) return;
    sending.current = true;
    setSaving(true);
    setError(null);
    setRepeatedOrder(null);
    const line = (item: Line) => ({
      description: item.description,
      quantity: decimal(item.quantity),
      unitPrice: item.unitPrice.trim() ? decimal(item.unitPrice) : null,
      vatRate: decimal(item.vatRate),
    });
    try {
      const result = await confirmCaptureAction({
        captureId,
        vehicle: { ...vehicleChoice, fillMissing: fillVehicle, draft: vehicleDraft },
        customer: { ...customerChoice, fillMissing: fillCustomer, draft: customerDraft },
        order: {
          mode: orderMode,
          id: orderMode === "existente" ? orderId : null,
          draft: orderDraft,
          services: services.map((item) => ({ ...line(item), serviceId: item.serviceId || null })),
          parts: parts.map(line),
        },
        reviewed: [...reviewed],
        seen: [
          ...matches.vehicles.flatMap((item) => [
            item.id,
            ...item.openOrders.map((order) => order.id),
          ]),
          ...matches.customers.map((item) => item.id),
        ],
        changeOwner,
        allowRepeat,
      });
      if ("url" in result) {
        router.push(result.url);
        return;
      }
      setError(result.error);
      if (result.matches) adopt(result.matches, vehicleDraft, customerDraft);
      if (result.repeatedOrder) setRepeatedOrder(result.repeatedOrder);
    } catch (failure) {
      console.error(failure);
      setError(clientErrorMessage(failure));
    } finally {
      sending.current = false;
      setSaving(false);
    }
  }

  function newLine(): Line {
    nextKey.current += 1;
    return {
      key: nextKey.current,
      serviceId: "",
      description: "",
      quantity: "1",
      unitPrice: "",
      vatRate: "",
      unsure: false,
    };
  }

  const fieldProps = { pending, reviewed, showEmpty, onReview: review };
  const ready = problems.length === 0 && waiting === 0;

  return (
    <div className="space-y-4">
      <p
        role="status"
        className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl p-3 text-sm ${
          ready ? "bg-[#CCFBF1] text-[#1F2937]" : "bg-amber-50 text-amber-900"
        }`}
      >
        <span>
          {ready
            ? "Está tudo pré-validado. Confirme com um clique."
            : waiting > 0
              ? `${waiting} ${waiting === 1 ? "campo precisa" : "campos precisam"} da sua confirmação. O resto está pré-validado.`
              : problems[0]}
        </span>
        {confirmable.length + unsureLines > 1 ? (
          <button type="button" onClick={confirmAll} className={SECONDARY}>
            Comparei com o original: está certo
          </button>
        ) : null}
      </p>

      <Card title="Veículo">
        <Chooser
          name="vehicle"
          conflict={
            vehicleChoice
              ? null
              : resolveVehicle(vehicleDraft, matches.vehicles).reason
          }
          choice={vehicleChoice}
          onChoose={(choice) => {
            setVehicleChoice(choice);
            setOrderId(null);
            setChangeOwner(false);
          }}
          options={matches.vehicles.map((item) => ({
            id: item.id,
            title: item.values.plate ?? "",
            detail: [
              item.values.brand,
              item.values.model,
              item.ownerName,
              ...item.matchedBy.map((key) => MATCH_LABELS[key]),
            ],
          }))}
          createLabel="Criar veículo"
          noneLabel="Sem veículo"
        />
        {vehicleChoice?.mode !== "nenhum" ? (
          <>
            <Fields
              prefix="vehicle"
              fields={
                vehicle
                  ? VEHICLE_FIELDS.filter(
                      ({ key }) =>
                        key === "plate" ||
                        key === "vin" ||
                        (key === "mileage" && orderMode === "nova") ||
                        (fillVehicle && missingVehicle.includes(key)),
                    )
                  : VEHICLE_FIELDS
              }
              draft={vehicleDraft}
              read={extraction.vehicle}
              {...fieldProps}
              required={vehicleChoice?.mode === "novo" ? ["plate"] : []}
              numeric={["year", "mileage"]}
              extra={orderMode === "nova" ? ["mileage"] : []}
              onChange={(key, value) => setVehicleDraft((draft) => ({ ...draft, [key]: value }))}
              onBlur={(key) => {
                if (key === "plate" || key === "vin") void search();
              }}
            />
            {vehicle ? (
              <FillMissing
                labels={VEHICLE_FIELDS}
                keys={missingVehicle}
                checked={fillVehicle}
                onChange={setFillVehicle}
              />
            ) : null}
          </>
        ) : null}
        {vehicleChoice?.mode === "nenhum" && !vehicleDraft.plate ? (
          <PlateSearch
            onSearch={(plate) => {
              const draft = { ...vehicleDraft, plate };
              setVehicleDraft(draft);
              setVehicleChoice({ mode: "novo", id: null });
              void search(draft);
            }}
          />
        ) : null}
      </Card>

      <Card title="Cliente">
        <Chooser
          name="customer"
          conflict={
            customerChoice
              ? null
              : resolveCustomer(customerDraft, matches.customers).reason
          }
          choice={customerChoice}
          onChoose={(choice) => {
            setCustomerChoice(choice);
            setChangeOwner(false);
          }}
          options={matches.customers.map((item) => ({
            id: item.id,
            title: item.values.name ?? "",
            detail: [
              item.values.nif,
              item.values.phone,
              ...item.matchedBy.map((key) => MATCH_LABELS[key]),
            ],
          }))}
          createLabel="Criar cliente"
          noneLabel="Sem cliente"
        />
        {customerChoice?.mode !== "nenhum" && (!customer || hasValues(customerDraft)) ? (
          <>
            <Fields
              prefix="customer"
              fields={
                customer
                  ? CUSTOMER_FIELDS.filter(
                      ({ key }) =>
                        key === "nif" ||
                        key === "phone" ||
                        key === "email" ||
                        (fillCustomer && missingCustomer.includes(key)),
                    )
                  : CUSTOMER_FIELDS
              }
              draft={customerDraft}
              read={extraction.customer}
              {...fieldProps}
              required={customerChoice?.mode === "novo" ? ["name"] : []}
              numeric={["nif"]}
              extra={customerChoice?.mode === "novo" ? ["nif", "phone"] : []}
              onChange={(key, value) => setCustomerDraft((draft) => ({ ...draft, [key]: value }))}
              onBlur={(key) => {
                if (key === "nif" || key === "phone" || key === "email") void search();
              }}
            />
            {!customer && matches.customers.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600">
                Se já for cliente, escreva o NIF, o telefone ou o email para encontrar a ficha.
              </p>
            ) : null}
            {customer ? (
              <FillMissing
                labels={CUSTOMER_FIELDS}
                keys={missingCustomer}
                checked={fillCustomer}
                onChange={setFillCustomer}
              />
            ) : null}
          </>
        ) : null}
        {ownerConflict ? (
          <div className="mt-4 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
            <p>
              O veículo {vehicle.values.plate} está em nome de {vehicle.ownerName}.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              {matches.customers.some((item) => item.id === vehicle.ownerId) ? (
                <button
                  type="button"
                  className={SECONDARY}
                  onClick={() => setCustomerChoice({ mode: "existente", id: vehicle.ownerId })}
                >
                  Usar {vehicle.ownerName}
                </button>
              ) : null}
              <label className="flex items-center gap-2 font-medium">
                <input
                  type="checkbox"
                  checked={changeOwner}
                  onChange={(event) => setChangeOwner(event.target.checked)}
                />
                Mudar o proprietário
              </label>
            </div>
          </div>
        ) : null}
      </Card>

      {canOpenOrder ? (
        <Card title="Folha de obra">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input
              type="checkbox"
              checked={withOrder}
              onChange={(event) => setWithOrder(event.target.checked)}
            />
            Abrir folha de obra
          </label>
          {withOrder && openOrders.length > 0 ? (
            <fieldset className="mt-3 space-y-2 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">
              <legend className="sr-only">Folha a usar</legend>
              <p>Este veículo já tem folha aberta.</p>
              {openOrders.map((order) => (
                <label key={order.id} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="order"
                    checked={orderId === order.id}
                    onChange={() => setOrderId(order.id)}
                  />
                  Só anexar o documento à {order.number}, sem acrescentar linhas
                </label>
              ))}
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="order"
                  checked={orderId === "nova"}
                  onChange={() => setOrderId("nova")}
                />
                Abrir outra folha
              </label>
            </fieldset>
          ) : null}
          {orderMode === "nova" ? (
            <>
              <label className="mt-3 block text-sm font-medium text-slate-700">
                Estado
                <select
                  value={orderDraft.status}
                  onChange={(event) =>
                    setOrderDraft((draft) => ({ ...draft, status: event.target.value }))
                  }
                  className={`${INPUT} border-slate-300`}
                >
                  <option value="recebida">Recebida: o veículo já deu entrada</option>
                  <option value="aberta">Aberta: o veículo ainda não chegou</option>
                </select>
              </label>
              <Fields
                prefix="order"
                fields={ORDER_FIELDS.filter((item) => item.key !== "status")}
                draft={orderDraft}
                read={extraction.order}
                {...fieldProps}
                extra={["date", "complaints", "notes"]}
                multiline={["complaints", "notes"]}
                date={["date"]}
                onChange={(key, value) => setOrderDraft((draft) => ({ ...draft, [key]: value }))}
              />
              <Lines
                title="Serviços e mão de obra"
                addLabel="Acrescentar serviço"
                lines={services}
                catalog={catalog}
                onChange={setServices}
                create={newLine}
              />
              <Lines
                title="Peças"
                addLabel="Acrescentar peça"
                lines={parts}
                onChange={setParts}
                create={newLine}
              />
            </>
          ) : null}
        </Card>
      ) : null}

      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={showEmpty}
          onChange={(event) => setShowEmpty(event.target.checked)}
        />
        Mostrar campos que não foram lidos
      </label>

      <div className="sticky bottom-0 -mx-5 -mb-5 space-y-2 rounded-b-3xl border-t border-slate-200 bg-white/95 p-4 backdrop-blur">
        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}{" "}
            {repeatedOrder ? (
              <>
                <Link href={`/folhas/${repeatedOrder.id}`} className="font-semibold underline">
                  Abrir {repeatedOrder.number}
                </Link>{" "}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void save(true)}
                  className="font-semibold underline"
                >
                  Abrir outra folha mesmo assim
                </button>
              </>
            ) : null}
          </p>
        ) : null}
        <button
          type="button"
          disabled={!ready || saving}
          onClick={() => void save()}
          className="min-h-12 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
        >
          {saving
            ? "A gravar..."
            : withOrder
              ? "Confirmar e abrir folha"
              : "Confirmar e guardar"}
        </button>
        {!ready && problems.length > 0 ? (
          <p className="text-center text-sm text-slate-600">{problems[0]}</p>
        ) : null}
      </div>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 p-4">
      <h3 className="mb-3 text-base font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Chooser({
  name,
  conflict,
  choice,
  options,
  createLabel,
  noneLabel,
  onChoose,
}: {
  name: string;
  conflict: string | null;
  choice: Choice | null;
  options: { id: string; title: string; detail: (string | null)[] }[];
  createLabel: string;
  noneLabel: string;
  onChoose: (choice: Choice) => void;
}) {
  const items = [
    ...options.map((option) => ({
      key: option.id,
      choice: { mode: "existente", id: option.id } as Choice,
      title: option.title,
      detail: option.detail.filter(Boolean).join(" · "),
    })),
    { key: "novo", choice: { mode: "novo", id: null } as Choice, title: createLabel, detail: "" },
    { key: "nenhum", choice: { mode: "nenhum", id: null } as Choice, title: noneLabel, detail: "" },
  ];
  return (
    <fieldset className="mb-3">
      <legend className="sr-only">Ficha a usar</legend>
      {conflict ? (
        <p className="mb-2 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          {conflict} Escolha a ficha certa.
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {items.map((item) => {
          const active = choice?.mode === item.choice.mode && choice.id === item.choice.id;
          return (
            <label
              key={item.key}
              className={`cursor-pointer rounded-xl border px-3 py-2 text-sm focus-within:ring-2 focus-within:ring-[#0D9488] ${
                active ? "border-[#0D9488] bg-[#CCFBF1]" : "border-slate-300"
              }`}
            >
              <input
                type="radio"
                name={name}
                checked={active}
                onChange={() => onChoose(item.choice)}
                className="sr-only"
              />
              <span className="font-semibold">{item.title}</span>
              {item.detail ? (
                <span className="block text-slate-600">{item.detail}</span>
              ) : null}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function Fields<K extends VehicleFieldKey | CustomerFieldKey | OrderFieldKey>({
  prefix,
  fields,
  draft,
  read,
  pending,
  reviewed,
  showEmpty,
  required = [],
  numeric = [],
  multiline = [],
  date = [],
  extra = [],
  onChange,
  onBlur,
  onReview,
}: {
  prefix: string;
  fields: readonly { key: K; label: string }[];
  draft: Record<K, string>;
  read: Record<K, { value: string | null; confidence: number }>;
  pending: PendingField[];
  reviewed: ReadonlySet<string>;
  showEmpty: boolean;
  required?: readonly string[];
  numeric?: readonly string[];
  multiline?: readonly string[];
  date?: readonly string[];
  /** Mostrar mesmo sem leitura. */
  extra?: readonly string[];
  onChange: (key: K, value: string) => void;
  onBlur?: (key: K) => void;
  onReview: (keys: string[]) => void;
}) {
  // Um campo que se apaga não pode desaparecer enquanto se escreve.
  const visible = fields.filter(
    ({ key }) =>
      showEmpty || draft[key] || read[key].value || required.includes(key) || extra.includes(key),
  );
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      {visible.map(({ key, label }) => {
        const id = `${prefix}.${key}`;
        const problem = pending.find((item) => item.key === id);
        const proven =
          !problem &&
          draft[key] !== "" &&
          (reviewed.has(id) ||
            (draft[key] === read[key].value && read[key].confidence >= REVIEW_THRESHOLD));
        const shared = {
          id,
          value: draft[key],
          "aria-invalid": Boolean(problem),
          "aria-describedby": problem ? `${id}-aviso` : undefined,
          onBlur: () => onBlur?.(key),
          className: `${INPUT} ${
            problem
              ? "border-amber-500 bg-amber-50"
              : proven
                ? "border-[#0D9488]/50"
                : "border-slate-300"
          }`,
        };
        return (
          <div key={key} className={multiline.includes(key) ? "sm:col-span-2" : undefined}>
            <label
              htmlFor={id}
              className="flex items-center gap-1 text-sm font-medium text-slate-700"
            >
              {label}
              {proven ? (
                <Check className="size-4 text-[#0D9488]" aria-label="pré-validado" />
              ) : null}
            </label>
            {multiline.includes(key) ? (
              <textarea
                {...shared}
                rows={3}
                onChange={(event) => onChange(key, event.target.value)}
              />
            ) : (
              <input
                {...shared}
                type={date.includes(key) ? "date" : "text"}
                inputMode={numeric.includes(key) ? "numeric" : undefined}
                autoComplete="off"
                onChange={(event) => onChange(key, event.target.value)}
              />
            )}
            {problem ? (
              <p
                id={`${id}-aviso`}
                className="mt-1 flex flex-wrap items-center gap-2 text-sm text-amber-900"
              >
                {problem.issue ?? "Leitura pouco segura."}
                {problem.blocking ? null : (
                  <button
                    type="button"
                    onClick={() => onReview([id])}
                    className="font-semibold underline"
                  >
                    Está certo
                  </button>
                )}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

function FillMissing<K extends string>({
  labels,
  keys,
  checked,
  onChange,
}: {
  labels: readonly { key: K; label: string }[];
  keys: K[];
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  if (keys.length === 0) return null;
  const names = keys.map((key) => labels.find((item) => item.key === key)?.label ?? key);
  return (
    <label className="mt-3 flex items-center gap-2 rounded-xl bg-[#F4FFFC] p-3 text-sm font-medium">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      Completar a ficha com o que lhe falta: {names.join(", ")}
    </label>
  );
}

function PlateSearch({ onSearch }: { onSearch: (plate: string) => void }) {
  const [plate, setPlate] = useState("");
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="text-sm font-medium text-slate-700">
        Procurar ou criar por matrícula
        <input
          value={plate}
          onChange={(event) => setPlate(event.target.value)}
          autoComplete="off"
          className={`${INPUT} border-slate-300`}
        />
      </label>
      <button
        type="button"
        disabled={!plate.trim()}
        onClick={() => onSearch(plate)}
        className={`${SECONDARY} min-h-12 disabled:opacity-50`}
      >
        Procurar
      </button>
    </div>
  );
}

function Lines({
  title,
  addLabel,
  lines,
  catalog,
  onChange,
  create,
}: {
  title: string;
  addLabel: string;
  lines: Line[];
  catalog?: CatalogOption[];
  onChange: (update: (lines: Line[]) => Line[]) => void;
  create: () => Line;
}) {
  const update = (key: number, change: Partial<Line>) =>
    onChange((current) =>
      current.map((line) => (line.key === key ? { ...line, ...change, unsure: false } : line)),
    );
  return (
    <div className="mt-4">
      <h4 className="text-sm font-semibold">{title}</h4>
      <ul className="mt-2 space-y-2">
        {lines.map((line, index) => {
          const service = catalog?.find((item) => item.id === line.serviceId);
          const label = (name: string) => `${name}, ${title.toLowerCase()}, linha ${index + 1}`;
          return (
            <li
              key={line.key}
              className={`grid gap-2 rounded-xl border p-3 sm:grid-cols-[minmax(0,1fr)_5rem_7rem_auto] ${
                line.unsure ? "border-amber-500 bg-amber-50" : "border-slate-200"
              }`}
            >
              <div className="space-y-2">
                {catalog ? (
                  <select
                    aria-label={label("Serviço do catálogo")}
                    value={line.serviceId}
                    onChange={(event) => {
                      const chosen = catalog.find((item) => item.id === event.target.value);
                      update(line.key, {
                        serviceId: event.target.value,
                        description: line.description || (chosen?.name ?? ""),
                      });
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                  >
                    <option value="">Fora do catálogo</option>
                    {catalog.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                ) : null}
                <input
                  aria-label={label("Descrição")}
                  placeholder="Descrição"
                  value={line.description}
                  onChange={(event) => update(line.key, { description: event.target.value })}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <input
                aria-label={label("Quantidade")}
                inputMode="decimal"
                value={line.quantity}
                onChange={(event) => update(line.key, { quantity: event.target.value })}
                className="self-start rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              <input
                aria-label={label("Preço unitário sem IVA")}
                inputMode="decimal"
                placeholder={service?.price ?? "0,00 €"}
                value={line.unitPrice}
                onChange={(event) => update(line.key, { unitPrice: event.target.value })}
                className="self-start rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
              />
              {!catalog ? (
                <select
                  aria-label={label("IVA")}
                  value={line.vatRate}
                  onChange={(event) => update(line.key, { vatRate: event.target.value })}
                  className="self-start rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">Escolha o IVA</option>
                  <option value="23">IVA 23%</option>
                  <option value="13">IVA 13%</option>
                  <option value="6">IVA 6%</option>
                  <option value="0">IVA 0%</option>
                </select>
              ) : null}
              <button
                type="button"
                aria-label={label("Retirar")}
                onClick={() => onChange((current) => current.filter((item) => item.key !== line.key))}
                className="self-start rounded-xl border border-slate-300 bg-white p-2.5 text-slate-700"
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
              {line.unsure ? (
                <p className="flex flex-wrap gap-2 text-sm text-amber-900 sm:col-span-4">
                  Confirme a linha com o original.
                  <button
                    type="button"
                    onClick={() => update(line.key, {})}
                    className="font-semibold underline"
                  >
                    Está certa
                  </button>
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <button
        type="button"
        onClick={() => onChange((current) => [...current, create()])}
        className={`${SECONDARY} mt-2 inline-flex items-center gap-2`}
      >
        <Plus className="size-4" aria-hidden />
        {addLabel}
      </button>
    </div>
  );
}
