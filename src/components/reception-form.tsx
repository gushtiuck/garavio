"use client";

import { notify } from "@/lib/toast";
import { applyMask, maskedCaret, type MaskKind } from "@/lib/masks";
import { useStateDraft } from "@/components/use-draft";
import { MoreFields } from "@/components/more-fields";
import { DraftNote } from "@/components/draft-note";
import { Banner } from "@/components/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { FreshForm } from "@/components/fresh-form";
import { SearchBox } from "@/components/search-box";
import { ServicePicker, type PickerService } from "@/components/service-picker";
import { SmartCapture } from "@/components/smart-capture";
import { clientErrorMessage } from "@/lib/client-errors";
import { formatPlate } from "@/lib/plate";
import {
  fillReception,
  matchesQuery,
  mechanicStatus,
  newPlate,
  rankMechanics,
  searchReception,
  similarCustomers,
  suggestedMechanic,
  vehicleLabel,
  type ReceptionData,
  type ReceptionFill,
  type ReceptionMechanic,
} from "@/lib/reception";
import { formatIsoDatePt, periodLabel } from "@/lib/workshop-time";
import type { CaptureFormDraft } from "@/modules/capture/service";
import { FindingList } from "@/components/finding-list";
import type { FindingCatalogService } from "@/components/finding-forms";
import type { Finding } from "@/lib/findings";
import { receiveVehicleAction } from "@/modules/reception/actions";

const NEW_VEHICLE = { plate: "", vin: "", brand: "", model: "", year: "", fuel: "" };
const NEW_CUSTOMER = {
  name: "", nif: "", phone: "", email: "", address: "", postalCode: "", city: "",
};
type VehicleDraft = typeof NEW_VEHICLE;
type CustomerDraft = typeof NEW_CUSTOMER;

type State = Omit<ReceptionFill, "customerId"> & {
  /** Id da ficha, "nova" para criar, ou null enquanto não se escolhe. */
  vehicle: string | null;
  customer: string | null;
  vehicleDraft: VehicleDraft;
  customerDraft: CustomerDraft;
  changeOwner: boolean;
  mileage: string;
  receivedAt: string;
  quoteId: string | null;
};

type Props = {
  data: ReceptionData;
  mechanics: ReceptionMechanic[];
  services: PickerService[];
  today: string;
  defaultReceivedAt: string;
  canCapture: boolean;
  canCreateCustomer: boolean;
  canCreateVehicle: boolean;
  /** Rascunho lido de uma fotografia ou de um documento. */
  fromCapture?: CaptureFormDraft;
  /** Viatura já escolhida, por exemplo a partir da ficha. */
  initialVehicleId?: string;
  deferredFindings?: Finding[];
  findingCatalog?: FindingCatalogService[];
  timeZone?: string;
};

const INPUT = "field mt-1 min-h-12";
/** Campos que se formatam enquanto se escreve. */
const MASKED: Record<string, MaskKind | undefined> = {
  plate: "plate",
  nif: "nif",
  phone: "phone",
  postalCode: "postalCode",
};
const SMALL_BUTTON =
  "btn btn-secondary";

export function ReceptionForm(props: Props) {
  return (
    <FreshForm
      version={`${props.fromCapture?.captureId ?? ""}:${props.initialVehicleId ?? ""}`}
    >
      <ReceptionFields {...props} />
    </FreshForm>
  );
}

function isOrder(orderId: string | null) {
  return orderId !== null && orderId !== "nova";
}

function pick<T extends Record<string, string>>(empty: T, read: Record<string, string | null>): T {
  return Object.fromEntries(
    Object.keys(empty).map((key) => [key, read[key] ?? ""]),
  ) as T;
}

function firstState({
  data,
  mechanics,
  today,
  defaultReceivedAt,
  fromCapture,
  initialVehicleId,
}: Props): State {
  const empty: State = {
    vehicle: null,
    customer: null,
    vehicleDraft: NEW_VEHICLE,
    customerDraft: NEW_CUSTOMER,
    changeOwner: false,
    mileage: "",
    receivedAt: defaultReceivedAt,
    quoteId: null,
    orderId: "nova",
    appointmentId: null,
    mechanicId: suggestedMechanic(mechanics)?.id ?? null,
    services: [],
    notes: "",
    damageNotes: "",
    promisedAt: "",
  };
  if (!fromCapture) {
    const vehicle = initialVehicleId
      ? data.vehicles.find((item) => item.id === initialVehicleId)
      : undefined;
    if (!vehicle) return empty;
    const fill = fillReception(vehicle.id, data, today, mechanics);
    return {
      ...empty,
      ...fill,
      vehicle: vehicle.id,
      customer: fill.customerId,
      mileage: vehicle.mileage != null ? String(vehicle.mileage) : "",
    };
  }

  const fill = fromCapture.vehicleId
    ? fillReception(fromCapture.vehicleId, data, today, mechanics)
    : null;
  const hasCustomer = Object.values(fromCapture.customer).some(Boolean);
  return {
    ...empty,
    ...(fill ?? {}),
    vehicle: fromCapture.vehicleId ?? (fromCapture.vehicle.plate ? "nova" : null),
    customer:
      fill && isOrder(fill.orderId)
        ? fill.customerId
        : (fromCapture.customerId ?? (hasCustomer ? "nova" : (fill?.customerId ?? null))),
    vehicleDraft: pick(NEW_VEHICLE, fromCapture.vehicle),
    customerDraft: pick(NEW_CUSTOMER, fromCapture.customer),
    mileage: fromCapture.vehicle.mileage ?? "",
    services: fromCapture.services.length > 0 ? fromCapture.services : (fill?.services ?? []),
    notes: [fill?.notes, fromCapture.notes].filter(Boolean).join("\n"),
  };
}

function ReceptionFields(props: Props) {
  const { data, mechanics, services, today, fromCapture } = props;
  const router = useRouter();
  const sending = useRef(false);
  const [state, setState] = useState(() => firstState(props));
  const [query, setQuery] = useState("");
  const [customerQuery, setCustomerQuery] = useState("");
  const [unsure, setUnsure] = useState<ReadonlySet<string>>(
    () => new Set(fromCapture?.unsure ?? []),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (change: Partial<State>) => setState((current) => ({ ...current, ...change }));

  const draft = useStateDraft<State>(
    `rececao:${fromCapture?.captureId ?? props.initialVehicleId ?? "nova"}`,
    "1",
    state,
    (saved) => {
      const exists = (id: string | null, list: readonly { id: string }[]) =>
        id === null || id === "nova" || list.some((item) => item.id === id);
      // Uma ficha que entretanto desapareceu já não se pode usar.
      if (!exists(saved.vehicle, data.vehicles) || !exists(saved.customer, data.customers)) return;
      setState({
        ...saved,
        orderId: exists(saved.orderId, data.orders) ? saved.orderId : null,
        appointmentId: exists(saved.appointmentId, data.appointments) ? saved.appointmentId : null,
        mechanicId: exists(saved.mechanicId, mechanics) ? saved.mechanicId : null,
        // A hora de chegada é a de agora, não a de quando se começou a escrever.
        receivedAt: props.defaultReceivedAt,
      });
    },
  );

  const vehicle = data.vehicles.find((item) => item.id === state.vehicle);
  const deferred = (props.deferredFindings ?? []).filter(
    (item) => vehicle && item.vehicle_id === vehicle.id,
  );
  const customer = data.customers.find((item) => item.id === state.customer);
  const orders = vehicle ? data.orders.filter((item) => item.vehicleId === vehicle.id) : [];
  const order = orders.find((item) => item.id === state.orderId);
  const appointments = vehicle
    ? data.appointments.filter(
        (item) => item.vehicleId === vehicle.id && item.customerId === state.customer,
      )
    : [];
  const owner =
    vehicle && !order && vehicle.customerId && vehicle.customerId !== state.customer
      ? data.customers.find((item) => item.id === vehicle.customerId)
      : undefined;
  const similar =
    state.customer === "nova" ? similarCustomers(state.customerDraft, data.customers) : [];
  const sameVehicle =
    state.vehicle === "nova" && state.vehicleDraft.plate
      ? data.vehicles.find(
          (item) => formatPlate(item.plate) === formatPlate(state.vehicleDraft.plate),
        )
      : undefined;
  const started = state.vehicle !== null || state.customer !== null;
  const ranked = rankMechanics(mechanics);
  const suggested = suggestedMechanic(mechanics);
  const plate = vehicle?.plate ?? (state.vehicle === "nova" ? state.vehicleDraft.plate : "");

  function selectVehicle(id: string, chosen: { orderId?: string; appointmentId?: string } = {}) {
    setState((current) => {
      const fill = fillReception(id, data, today, mechanics, chosen);
      const fixed = isOrder(fill.orderId);
      return {
        ...current,
        ...fill,
        vehicle: id,
        // Um cliente já escolhido fica; a folha é que manda sempre.
        customer: fixed ? fill.customerId : (current.customer ?? fill.customerId),
        changeOwner: false,
        // O que já se escreveu ou leu do documento não se perde.
        services: current.services.length > 0 ? current.services : fill.services,
        // As notas de outra folha não passam para esta.
        notes: fill.notes || (isOrder(current.orderId) ? "" : current.notes),
      };
    });
    setError(null);
  }

  function selectCustomer(id: string) {
    const owned = data.vehicles.filter((item) => item.customerId === id);
    set({ customer: id });
    if (!state.vehicle && owned.length === 1) selectVehicle(owned[0].id);
    setError(null);
  }

  function choose(key: string) {
    const [kind, id] = key.split(":");
    setQuery("");
    if (kind === "folha") {
      const chosen = data.orders.find((item) => item.id === id);
      if (chosen) selectVehicle(chosen.vehicleId, { orderId: id });
    } else if (kind === "marcacao") {
      const chosen = data.appointments.find((item) => item.id === id);
      if (chosen) {
        set({ customer: chosen.customerId });
        selectVehicle(chosen.vehicleId, { appointmentId: id });
      }
    } else if (kind === "viatura") {
      selectVehicle(id);
    } else if (kind === "cliente") {
      selectCustomer(id);
    } else if (kind === "novaviatura") {
      set({
        vehicle: "nova",
        vehicleDraft: { ...NEW_VEHICLE, plate: formatPlate(query) },
        orderId: "nova",
        appointmentId: null,
      });
    } else if (kind === "novocliente") {
      createCustomer(query);
    }
  }

  function createCustomer(text: string) {
    const digits = text.replace(/\D/g, "");
    const isNumber = digits.length >= 9 && !/\p{L}/u.test(text);
    set({
      customer: "nova",
      customerDraft: {
        ...NEW_CUSTOMER,
        ...(!isNumber
          ? { name: text.trim() }
          : /^(9|2)/.test(digits.slice(-9))
            ? { phone: text.trim() }
            : { nif: digits }),
      },
    });
    setCustomerQuery("");
  }

  const typedPlate = props.canCreateVehicle ? newPlate(query, data.vehicles) : null;
  const mainOptions = [
    ...searchReception(query, data, today).map((hit) => ({
      key: `${hit.kind}:${hit.id}`,
      title: hit.title,
      detail: hit.detail,
    })),
    ...(typedPlate
      ? [{ key: "novaviatura:", title: `Criar viatura ${formatPlate(typedPlate)}`, detail: "Matrícula nova na oficina" }]
      : props.canCreateCustomer && query.trim().length > 2
        ? [{ key: "novocliente:", title: `Criar cliente «${query.trim()}»`, detail: "" }]
        : []),
  ];

  const problem = !state.vehicle
    ? "Escolha ou crie a viatura."
    : state.vehicle === "nova" && !state.vehicleDraft.plate.trim()
      ? "Indique a matrícula."
      : sameVehicle
        ? "Essa matrícula já tem ficha: use-a."
        : !state.customer
          ? "Escolha ou crie o cliente."
          : state.customer === "nova" && !state.customerDraft.name.trim()
            ? "Indique o nome do cliente."
            : owner && !state.changeOwner
              ? "Decida de quem é a viatura."
              : !state.orderId
                ? "Escolha a folha de obra."
                : !order && state.services.length === 0
                  ? "Escolha pelo menos um serviço."
                  : !state.mileage.trim()
                    ? "Indique os quilómetros."
                    : null;

  async function save() {
    if (sending.current || problem) return;
    sending.current = true;
    setSaving(true);
    setError(null);
    try {
      const result = await receiveVehicleAction({
        workOrderId: order?.id ?? null,
        appointmentId: state.appointmentId,
        quoteId: state.quoteId,
        vehicle: { ...state.vehicleDraft, id: vehicle?.id ?? null },
        customer: { ...state.customerDraft, id: customer?.id ?? null },
        changeOwner: Boolean(owner && state.changeOwner),
        mechanicId: state.mechanicId,
        mileageIn: state.mileage,
        receivedAt: state.receivedAt,
        promisedAt: state.promisedAt,
        services: order ? [] : state.services,
        damageNotes: state.damageNotes,
        notes: state.notes,
        captureId: fromCapture?.captureId ?? null,
        seen: [...similar, ...orders].map((item) => item.id),
      });
      if ("url" in result) {
        draft.forget();
        notify(`Entrada registada${plate ? `: ${plate}` : ""}.`);
        router.push(result.url);
        return;
      }
      setError(result.error);
      // Outra pessoa pode ter criado a ficha entretanto: traz os dados novos.
      router.refresh();
    } catch (failure) {
      console.error(failure);
      setError(clientErrorMessage(failure));
    } finally {
      sending.current = false;
      setSaving(false);
    }
  }

  function field<K extends string>(
    group: "vehicle" | "customer",
    key: K,
    label: string,
    options: { inputMode?: "numeric" | "tel" | "email"; required?: boolean } = {},
  ) {
    const id = `${group}.${key}`;
    const draft = group === "vehicle" ? state.vehicleDraft : state.customerDraft;
    const warn = unsure.has(id);
    return (
      <div key={id}>
        <label htmlFor={id} className="text-sm font-medium text-slate-700">
          {label}
          {options.required ? " *" : ""}
        </label>
        <input
          id={id}
          value={(draft as Record<string, string>)[key]}
          inputMode={options.inputMode}
          autoComplete="off"
          aria-describedby={warn ? `${id}-aviso` : undefined}
          onChange={(event) => {
            const input = event.currentTarget;
            const mask = MASKED[key];
            const value = mask ? applyMask(mask, input.value) : input.value;
            if (mask && value !== input.value) {
              const caret = maskedCaret(
                input.value.slice(0, input.selectionStart ?? undefined),
                value,
              );
              // Depois de o React escrever o valor, o cursor volta ao sítio.
              requestAnimationFrame(() => input.setSelectionRange(caret, caret));
            }
            const change = { ...draft, [key]: value };
            set(
              group === "vehicle"
                ? { vehicleDraft: change as VehicleDraft }
                : { customerDraft: change as CustomerDraft },
            );
            setUnsure((current) => new Set([...current].filter((item) => item !== id)));
          }}
          className={`${INPUT} ${warn ? "field-warn" : ""}`}
        />
        {warn ? (
          <p id={`${id}-aviso`} className="mt-1 text-sm text-amber-900">
            Leitura pouco segura: confira.
          </p>
        ) : null}
      </div>
    );
  }

  const ownedVehicles = customer
    ? data.vehicles.filter((item) => item.customerId === customer.id)
    : [];

  return (
    <form
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      {draft.restored ? (
        <DraftNote
          onDiscard={() => {
            draft.forget();
            setState(firstState(props));
          }}
        />
      ) : null}
      {(data.quotes ?? []).length > 0 ? (
        <label className="label">
          Puxar orçamento
          <select
            value={state.quoteId ?? ""}
            onChange={(event) => {
              const quote = (data.quotes ?? []).find((item) => item.id === event.target.value);
              if (!quote) {
                set({ quoteId: null });
                return;
              }
              set({
                quoteId: quote.id,
                customer: quote.customerId,
                appointmentId: quote.appointmentId,
                notes: quote.notes ?? "",
                orderId: "nova",
                services: quote.services.map((service) => ({
                  serviceId: service.serviceId,
                  description: service.description,
                  quantity: service.quantity,
                  unitPrice: service.laborCents / 100,
                })),
              });
              selectVehicle(quote.vehicleId);
            }}
            className={INPUT}
          >
            <option value="">Sem orçamento</option>
            {(data.quotes ?? []).map((quote) => {
              const vehicle = data.vehicles.find((item) => item.id === quote.vehicleId);
              const customerName = data.customers.find((item) => item.id === quote.customerId)?.name;
              return (
                <option key={quote.id} value={quote.id}>
                  {quote.number} · {customerName ?? "Cliente"} · {vehicle?.plate ?? "Viatura"}
                </option>
              );
            })}
          </select>
          <span className="mt-1 block text-xs font-normal text-slate-600">
            Puxar o orçamento preenche a folha e marca-o como aprovado, porque o cliente o aceitou.
          </span>
        </label>
      ) : null}
      {!state.vehicle ? (
        <div className="rounded-2xl bg-brand-page p-4">
          <SearchBox
            label={customer || state.customer === "nova" ? "Matrícula da viatura" : "Quem chegou?"}
            placeholder="Matrícula, cliente, telefone ou n.º da folha"
            value={query}
            options={mainOptions}
            onValue={setQuery}
            onSelect={choose}
          />
          {ownedVehicles.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {ownedVehicles.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectVehicle(item.id)}
                  className={SMALL_BUTTON}
                >
                  {[item.plate, vehicleLabel(item)].filter(Boolean).join(" · ")}
                </button>
              ))}
            </div>
          ) : null}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            {props.canCapture ? <SmartCapture origin="rececao" /> : null}
            {props.canCreateVehicle ? (
              <button
                type="button"
                onClick={() => set({ vehicle: "nova", vehicleDraft: NEW_VEHICLE })}
                className={SMALL_BUTTON}
              >
                Nova viatura
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {deferred.length > 0 ? (
        <div className="banner banner-warning p-4">
          <h3 className="text-base font-bold">Notas para esta visita</h3>
          <FindingList
            findings={deferred}
            canWrite
            timeZone={props.timeZone ?? "Europe/Lisbon"}
            catalog={props.findingCatalog ?? []}
          />
        </div>
      ) : null}

      {started ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {state.vehicle ? (
            <Card
              title="Viatura"
              onChange={() =>
                set({
                  vehicle: null,
                  vehicleDraft: NEW_VEHICLE,
                  orderId: "nova",
                  appointmentId: null,
                  changeOwner: false,
                  ...(order ? { notes: "", damageNotes: "", promisedAt: "" } : {}),
                  // O cliente que veio com a viatura sai com ela.
                  ...(vehicle && vehicle.customerId === state.customer ? { customer: null } : {}),
                })
              }
            >
              {vehicle ? (
                <p>
                  <span className="text-2xl font-semibold tracking-wide">{vehicle.plate}</span>
                  <span className="block text-sm text-slate-600">
                    {vehicleLabel(vehicle) || "Sem marca nem modelo"}
                  </span>
                </p>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {field("vehicle", "plate", "Matrícula", { required: true })}
                    {field("vehicle", "brand", "Marca")}
                    {field("vehicle", "model", "Modelo")}
                  </div>
                  {sameVehicle ? (
                    <Notice>
                      {sameVehicle.plate} já tem ficha.{" "}
                      <button
                        type="button"
                        onClick={() => selectVehicle(sameVehicle.id)}
                        className="font-semibold underline"
                      >
                        Usar essa ficha
                      </button>
                    </Notice>
                  ) : null}
                  <MoreFields className="mt-3" open={["vin", "year", "fuel"].some((key) => unsure.has(`vehicle.${key}`))}>
                    {field("vehicle", "vin", "VIN")}
                    {field("vehicle", "year", "Ano", { inputMode: "numeric" })}
                    {field("vehicle", "fuel", "Combustível")}
                  </MoreFields>
                </>
              )}
            </Card>
          ) : null}

          <Card
            title="Cliente"
            onChange={
              state.customer && !order
                ? () => set({ customer: null, customerDraft: NEW_CUSTOMER, changeOwner: false, appointmentId: null })
                : undefined
            }
          >
            {customer ? (
              <p>
                <span className="text-lg font-semibold">{customer.name}</span>
                <span className="block text-sm text-slate-600">
                  {[customer.phone, customer.nif].filter(Boolean).join(" · ") || "Sem contacto"}
                </span>
              </p>
            ) : state.customer === "nova" ? (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  {field("customer", "name", "Nome", { required: true })}
                  {field("customer", "phone", "Telefone", { inputMode: "tel" })}
                  {field("customer", "nif", "NIF", { inputMode: "numeric" })}
                </div>
                {similar.map((item) => (
                  <Notice key={item.id}>
                    {item.name} já tem este NIF ou contacto.{" "}
                    <button
                      type="button"
                      onClick={() => selectCustomer(item.id)}
                      className="font-semibold underline"
                    >
                      Usar essa ficha
                    </button>
                  </Notice>
                ))}
                <MoreFields className="mt-3"
                  open={["email", "address", "postalCode", "city"].some((key) =>
                    unsure.has(`customer.${key}`),
                  )}
                >
                  {field("customer", "email", "Email", { inputMode: "email" })}
                  {field("customer", "address", "Morada")}
                  {field("customer", "postalCode", "Código postal")}
                  {field("customer", "city", "Localidade")}
                </MoreFields>
              </>
            ) : (
              <SearchBox
                label="Nome, telefone ou NIF"
                value={customerQuery}
                onValue={setCustomerQuery}
                onSelect={(key) =>
                  key === "novo" ? createCustomer(customerQuery) : selectCustomer(key)
                }
                options={[
                  ...(customerQuery.trim()
                    ? data.customers
                        .filter((item) =>
                          matchesQuery(customerQuery, [item.name, item.nif, item.phone, item.email]),
                        )
                        .slice(0, 8)
                        .map((item) => ({
                          key: item.id,
                          title: item.name,
                          detail: [item.phone, item.nif].filter(Boolean).join(" · "),
                        }))
                    : []),
                  ...(props.canCreateCustomer
                    ? [
                        {
                          key: "novo",
                          title: customerQuery.trim()
                            ? `Criar cliente «${customerQuery.trim()}»`
                            : "Criar cliente",
                        },
                      ]
                    : []),
                ]}
              />
            )}
            {owner && state.customer ? (
              <Notice>
                A viatura está em nome de {owner.name}.{" "}
                <button
                  type="button"
                  onClick={() => set({ customer: owner.id, changeOwner: false })}
                  className="font-semibold underline"
                >
                  Usar {owner.name}
                </button>
                {props.canCreateVehicle ? (
                  <label className="mt-2 flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={state.changeOwner}
                      onChange={(event) => set({ changeOwner: event.target.checked })}
                    />
                    Mudou de dono
                  </label>
                ) : null}
              </Notice>
            ) : null}
          </Card>
        </div>
      ) : null}

      {state.vehicle ? (
        <Card title="Entrada">
          {orders.length > 0 ? (
            <fieldset className="mb-4">
              <legend className="text-sm font-medium text-slate-700">Folha de obra</legend>
              <div className="mt-1 flex flex-wrap gap-2">
                {[
                  ...orders.map((item) => ({
                    id: item.id,
                    label: `${item.number}${item.received ? " (já deu entrada)" : ""}`,
                  })),
                  { id: "nova", label: "Abrir folha nova" },
                ].map((item) => (
                  <label
                    key={item.id}
                    className={`cursor-pointer rounded-xl border px-3 py-2.5 text-sm font-semibold focus-within:ring-2 focus-within:ring-brand-teal ${
                      state.orderId === item.id ? "border-brand-teal bg-brand-mint" : ""
                    }`}
                  >
                    <input
                      type="radio"
                      name="order"
                      className="sr-only"
                      checked={state.orderId === item.id}
                      onChange={() =>
                        item.id === "nova"
                          ? set({ orderId: "nova", notes: "", damageNotes: "", promisedAt: "" })
                          : selectVehicle(vehicle!.id, { orderId: item.id })
                      }
                    />
                    {item.label}
                  </label>
                ))}
              </div>
            </fieldset>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="label">
              Quilómetros *
              <input
                value={state.mileage}
                inputMode="numeric"
                autoComplete="off"
                placeholder={vehicle?.mileage ? `Última: ${vehicle.mileage.toLocaleString("pt-PT")}` : ""}
                onChange={(event) => {
                  set({ mileage: event.target.value });
                  setUnsure((current) => new Set([...current].filter((item) => item !== "vehicle.mileage")));
                }}
                className={`${INPUT} ${
                  unsure.has("vehicle.mileage") ? "field-warn" : ""
                }`}
              />
              {unsure.has("vehicle.mileage") ? (
                <span className="mt-1 block text-amber-900">Leitura pouco segura: confira.</span>
              ) : null}
              {vehicle?.mileage && Number(state.mileage.replace(/[\s.]/g, "")) < vehicle.mileage && state.mileage.length >= String(vehicle.mileage).length - 1 ? (
                <span className="mt-1 block text-amber-900">
                  A ficha já tem {vehicle.mileage.toLocaleString("pt-PT")} km.
                </span>
              ) : null}
            </label>
            <label className="label">
              Mecânico
              <select
                value={state.mechanicId ?? ""}
                onChange={(event) => set({ mechanicId: event.target.value || null })}
                className={INPUT}
              >
                {ranked.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} · {mechanicStatus(item, today)}
                  </option>
                ))}
                <option value="">Decidir depois</option>
              </select>
              {suggested && suggested.id === state.mechanicId ? (
                <span className="mt-1 block text-slate-600">
                  Sugerido por ser quem está livre mais cedo. Pode mudar.
                </span>
              ) : null}
            </label>
          </div>

          <div className="mt-4">
            {order ? (
              <p className="text-sm">
                <span className="font-medium text-slate-700">Serviços da folha: </span>
                {order.services.join(", ") || "sem serviços"}
              </p>
            ) : (
              <ServicePicker
                label="Serviços *"
                catalog={services}
                value={state.services}
                allowFree
                onChange={(next) => set({ services: next })}
              />
            )}
          </div>

          <label className="label mt-4">
            Queixas e observações
            <textarea
              value={state.notes}
              rows={2}
              onChange={(event) => set({ notes: event.target.value })}
              className={INPUT}
            />
          </label>

          <MoreFields className="mt-3" label="Hora de entrada, prazo, danos e marcação" open={state.damageNotes !== ""}>
            <label className="label">
              Entrada
              <input
                type="datetime-local"
                required
                value={state.receivedAt}
                onChange={(event) => set({ receivedAt: event.target.value })}
                className={INPUT}
              />
            </label>
            <label className="label">
              Conclusão prevista
              <input
                type="datetime-local"
                value={state.promisedAt}
                onChange={(event) => set({ promisedAt: event.target.value })}
                className={INPUT}
              />
            </label>
            <label className="label">
              Danos existentes
              <input
                value={state.damageNotes}
                onChange={(event) => set({ damageNotes: event.target.value })}
                className={INPUT}
              />
            </label>
            {appointments.length > 0 ? (
              <label className="label">
                Marcação
                <select
                  value={state.appointmentId ?? ""}
                  onChange={(event) => set({ appointmentId: event.target.value || null })}
                  className={INPUT}
                >
                  <option value="">Sem marcação</option>
                  {appointments.map((item) => (
                    <option key={item.id} value={item.id}>
                      {formatIsoDatePt(item.date)}, {periodLabel(item.period).toLowerCase()}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </MoreFields>
        </Card>
      ) : null}

      {fromCapture && fromCapture.partCount > 0 ? (
        <Notice>
          O documento também tem peças, que não entram por aqui.{" "}
          <Link href={`/captura/${fromCapture.captureId}`} className="font-semibold underline">
            Importar a folha completa
          </Link>
        </Notice>
      ) : null}
      {error ? (
        <Banner tone="error">{error}</Banner>
      ) : null}
      {started ? (
        <div>
          <button
            type="submit"
            disabled={saving || problem !== null}
            className="btn btn-primary min-h-12 w-full"
          >
            {saving ? "A gravar..." : `Dar entrada${plate ? ` a ${plate}` : ""}`}
          </button>
          {problem ? (
            <p role="status" className="mt-2 text-center text-sm text-slate-600">
              {problem}
            </p>
          ) : null}
        </div>
      ) : null}
    </form>
  );
}

function Card({
  title,
  onChange,
  children,
}: {
  title: string;
  onChange?: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="card-inner">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-base font-bold">{title}</h3>
        {onChange ? (
          <button
            type="button"
            aria-label={`Trocar ${title.toLowerCase()}`}
            onClick={onChange}
            className="text-sm font-semibold text-slate-700 underline"
          >
            Trocar
          </button>
        ) : null}
      </div>
      {children}
    </section>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <Banner tone="warning" className="mt-3">
      {children}
    </Banner>
  );
}
