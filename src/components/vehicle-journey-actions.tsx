"use client";

import { notify } from "@/lib/toast";
import { useConfirm } from "@/components/confirm-dialog";
import { Banner } from "@/components/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { runAction, type FormAction } from "@/components/action-runner";
import { ServicePicker, type PickerService } from "@/components/service-picker";
import { clientErrorMessage } from "@/lib/client-errors";
import type { ReceptionService } from "@/lib/reception";
import type { JourneyService } from "@/lib/vehicle-journey";
import { workOrderServiceStatusLabel } from "@/lib/work-orders";
import { convertWorkOrderToInvoiceAction } from "@/modules/billing/actions";
import { receiveVehicleAction } from "@/modules/reception/actions";
import {
  addWorkOrderNoteAction,
  addWorkOrderPartAction,
  completeWorkServiceAction,
  logWorkTimeAction,
  pauseWorkSessionAction,
  startWorkSessionAction,
} from "@/modules/work-orders/actions";

const PRIMARY =
  "btn btn-primary min-h-11";
const SECONDARY =
  "btn btn-secondary min-h-11";
const INPUT =
  "field mt-1 min-h-12";

type MechanicOption = { id: string; name: string; label: string };

/** Corre uma ação e atualiza a página; um erro fica à vista. */
function useJourneyAction() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(action: FormAction, fields: Record<string, string>, done?: () => void) {
    setError(null);
    startTransition(async () => {
      const formData = new FormData();
      for (const [name, value] of Object.entries(fields)) formData.set(name, value);
      const result = await runAction(action, formData);
      if (result?.error) setError(result.error);
      else done?.();
      router.refresh();
    });
  }
  return { run, pending, error };
}

function ErrorText({ children }: { children: string | null }) {
  return children ? (
    <Banner tone="error" className="mt-2">{children}</Banner>
  ) : null;
}

/** Um botão, uma ação. Com `question`, pergunta antes: um aviso ao cliente não se desfaz. */
export function JourneyButton({
  action,
  fields,
  label,
  question,
  primary = false,
}: {
  action: FormAction;
  fields: Record<string, string>;
  label: string;
  question?: string;
  primary?: boolean;
}) {
  const { run, pending, error } = useJourneyAction();
  const { confirm, dialog } = useConfirm();

  async function go() {
    if (question && !(await confirm({ title: label, question, confirmLabel: "Sim, continuar" }))) {
      return;
    }
    run(action, fields, () => notify(`${label}: feito.`));
  }

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() => void go()}
        className={primary ? PRIMARY : SECONDARY}
      >
        {pending ? "A guardar..." : label}
      </button>
      <ErrorText>{error}</ErrorText>
      {dialog}
    </div>
  );
}

/** Pede a fatura da folha pelo fluxo de saída já existente; o erro fica à vista. */
export function ConvertVisitInvoiceButton({
  workOrderId,
  number,
}: {
  workOrderId: string;
  number: string;
}) {
  const router = useRouter();
  const { confirm, dialog } = useConfirm();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function convert() {
    if (pending) return;
    if (
      !(await confirm({
        title: "Converter em fatura",
        question: `A folha ${number} vai seguir para faturação.`,
        confirmLabel: "Converter",
      }))
    ) {
      return;
    }
    setError(null);
    startTransition(async () => {
      const formData = new FormData();
      formData.set("workOrderId", workOrderId);
      const result = await runAction(convertWorkOrderToInvoiceAction, formData);
      if (result?.error) setError(result.error);
      else if (!result?.cancelled) notify(result?.message ?? "Pedido de faturação enviado.");
      router.refresh();
    });
  }

  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() => void convert()}
        className={SECONDARY}
        aria-label={`Converter ${number} em fatura`}
      >
        {pending ? "A converter..." : "Converter em fatura"}
      </button>
      <ErrorText>{error}</ErrorText>
      {dialog}
    </div>
  );
}

/** Dar entrada sem sair da ficha: só os quilómetros são precisos, o resto vem da marcação. */
export function ArrivalForm({
  vehicle,
  visit,
  initialServices,
  catalog,
  mechanics,
  initialMechanicId,
}: {
  vehicle: { id: string; plate: string; mileage: number | null };
  visit: {
    orderId: string | null;
    appointmentId: string | null;
    customerId: string;
    notes: string;
    damageNotes: string;
    promisedAt: string;
    services: string[];
  };
  initialServices: ReceptionService[];
  catalog: PickerService[];
  mechanics: MechanicOption[];
  initialMechanicId: string | null;
}) {
  const router = useRouter();
  const sending = useRef(false);
  const [mileage, setMileage] = useState("");
  const [mechanicId, setMechanicId] = useState(initialMechanicId ?? "");
  const [services, setServices] = useState(initialServices);
  const [notes, setNotes] = useState(visit.notes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (sending.current) return;
    sending.current = true;
    setSaving(true);
    setError(null);
    try {
      const result = await receiveVehicleAction({
        workOrderId: visit.orderId,
        appointmentId: visit.appointmentId,
        vehicle: { id: vehicle.id, plate: "", vin: "", brand: "", model: "", year: "", fuel: "" },
        customer: {
          id: visit.customerId,
          name: "", nif: "", phone: "", email: "", address: "", postalCode: "", city: "",
        },
        changeOwner: false,
        mechanicId: mechanicId || null,
        mileageIn: mileage,
        receivedAt: new Date().toISOString(),
        promisedAt: visit.promisedAt,
        services: visit.orderId ? [] : services,
        damageNotes: visit.damageNotes,
        notes,
        captureId: null,
        seen: [],
      });
      if ("error" in result) setError(result.error);
      router.refresh();
    } catch (failure) {
      console.error(failure);
      setError(clientErrorMessage(failure));
    } finally {
      sending.current = false;
      setSaving(false);
    }
  }

  const ready = mileage.trim() !== "" && (visit.orderId !== null || services.length > 0);
  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="label">
          Quilómetros *
          <input
            value={mileage}
            onChange={(event) => setMileage(event.target.value)}
            inputMode="numeric"
            autoComplete="off"
            placeholder={vehicle.mileage ? `Última: ${vehicle.mileage.toLocaleString("pt-PT")}` : ""}
            className={INPUT}
          />
        </label>
        <label className="label">
          Mecânico
          <select
            value={mechanicId}
            onChange={(event) => setMechanicId(event.target.value)}
            className={INPUT}
          >
            {mechanics.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
            <option value="">Decidir depois</option>
          </select>
        </label>
      </div>
      {visit.orderId ? (
        <p className="text-sm">
          <span className="font-medium text-slate-700">Serviços da folha: </span>
          {visit.services.join(", ") || "sem serviços"}
        </p>
      ) : (
        <ServicePicker
          label="Serviços *"
          catalog={catalog}
          value={services}
          allowFree
          onChange={setServices}
        />
      )}
      <label className="label">
        Queixas e observações
        <textarea
          value={notes}
          rows={2}
          maxLength={2000}
          onChange={(event) => setNotes(event.target.value)}
          className={INPUT}
        />
      </label>
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={saving || !ready} className={PRIMARY}>
          {saving ? "A gravar..." : `Chegou: dar entrada a ${vehicle.plate}`}
        </button>
        <Link
          href={`/rececao?viatura=${vehicle.id}`}
          className="text-sm font-semibold text-slate-700 underline"
        >
          Receção completa
        </Link>
      </div>
    </form>
  );
}

const SERVICE_TONES: Record<string, string> = {
  em_execucao: "bg-sky-100 text-sky-900",
  pausado: "bg-amber-100 text-amber-900",
  concluido: "bg-brand-mint text-foreground",
};

/** Os serviços da folha, com começar, pausar e concluir. */
export function RepairServices({
  services,
  mechanics,
  initialMechanicId,
  canExecute,
}: {
  services: JourneyService[];
  mechanics: MechanicOption[];
  initialMechanicId: string | null;
  canExecute: boolean;
}) {
  const { run, pending, error } = useJourneyAction();
  const [mechanicId, setMechanicId] = useState(initialMechanicId ?? "");
  const toStart = services.some((item) => ["pendente", "pausado"].includes(item.status));

  return (
    <div>
      {canExecute && toStart ? (
        <label className="mb-3 label sm:max-w-sm">
          Quem faz o trabalho
          <select
            value={mechanicId}
            onChange={(event) => setMechanicId(event.target.value)}
            className={INPUT}
          >
            <option value="">Escolher mecânico</option>
            {mechanics.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}
      <ul className="divide-y divide-line">
        {services.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <div className="min-w-0">
              <p className="break-words text-sm font-medium">{item.description}</p>
              <p className="mt-1 text-sm text-slate-600">
                <span
                  className={`rounded-lg px-2 py-0.5 font-medium ${SERVICE_TONES[item.status] ?? "bg-slate-100 text-slate-700"}`}
                >
                  {workOrderServiceStatusLabel(item.status)}
                </span>
                {` ${item.runningBy ?? mechanics.find((one) => one.id === item.mechanicId)?.name ?? ""}`}
              </p>
            </div>
            {canExecute && item.status !== "concluido" ? (
              <div className="flex gap-2">
                {item.status === "em_execucao" ? (
                  <button
                    type="button"
                    disabled={pending}
                    aria-label={`Pausar ${item.description}`}
                    onClick={() => run(pauseWorkSessionAction, { serviceId: item.id })}
                    className={SECONDARY}
                  >
                    Pausar
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={pending || !mechanicId}
                    aria-label={`${item.status === "pausado" ? "Retomar" : "Começar"} ${item.description}`}
                    onClick={() => run(startWorkSessionAction, { serviceId: item.id, mechanicId })}
                    className={SECONDARY}
                  >
                    {item.status === "pausado" ? "Retomar" : "Começar"}
                  </button>
                )}
                <button
                  type="button"
                  disabled={pending}
                  aria-label={`Concluir ${item.description}`}
                  onClick={() => 
                    run(completeWorkServiceAction, { serviceId: item.id, mechanicId })
                  }
                  className={SECONDARY}
                >
                  Concluir
                </button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      <ErrorText>{error}</ErrorText>
      {canExecute && toStart ? (
        <WorkTimeForm
          services={services.filter((item) => ["pendente", "pausado"].includes(item.status))}
          mechanicId={mechanicId}
        />
      ) : null}
    </div>
  );
}

/** Tempo que ninguém contou na altura. */
function WorkTimeForm({
  services,
  mechanicId,
}: {
  services: JourneyService[];
  mechanicId: string;
}) {
  const { run, pending, error } = useJourneyAction();
  const [chosen, setChosen] = useState("");
  const [minutes, setMinutes] = useState("");
  const serviceId = services.some((item) => item.id === chosen) ? chosen : services[0]!.id;

  return (
    <details className="mt-2 border-t border-line pt-3">
      <summary className="cursor-pointer text-sm font-semibold">Registar tempo já feito</summary>
      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          run(logWorkTimeAction, { serviceId, mechanicId, minutes }, () => setMinutes(""));
        }}
      >
        <label className="min-w-0 flex-1 basis-56 text-sm font-medium text-slate-700">
          Serviço
          <select
            value={serviceId}
            onChange={(event) => setChosen(event.target.value)}
            className={INPUT}
          >
            {services.map((item) => (
              <option key={item.id} value={item.id}>
                {item.description}
              </option>
            ))}
          </select>
        </label>
        <label className="w-32 text-sm font-medium text-slate-700">
          Minutos
          <input
            value={minutes}
            onChange={(event) => setMinutes(event.target.value)}
            inputMode="numeric"
            autoComplete="off"
            className={INPUT}
          />
        </label>
        <button
          type="submit"
          disabled={pending || !mechanicId || !minutes.trim()}
          className={SECONDARY}
        >
          {pending ? "A guardar..." : "Registar tempo"}
        </button>
      </form>
      <ErrorText>{error}</ErrorText>
    </details>
  );
}

const EMPTY_PART = { description: "", quantity: "1", unitPrice: "", vatRate: "23" };

export function PartForm({ workOrderId }: { workOrderId: string }) {
  const { run, pending, error } = useJourneyAction();
  const [part, setPart] = useState(EMPTY_PART);
  const field = (name: keyof typeof EMPTY_PART, label: string, width: string) => (
    <label className={`text-sm font-medium text-slate-700 ${width}`}>
      {label}
      <input
        value={part[name]}
        onChange={(event) => setPart({ ...part, [name]: event.target.value })}
        inputMode={name === "description" ? "text" : "decimal"}
        autoComplete="off"
        className={INPUT}
      />
    </label>
  );

  return (
    <form
      className="mt-3"
      onSubmit={(event) => {
        event.preventDefault();
        run(addWorkOrderPartAction, { workOrderId, ...part }, () => setPart(EMPTY_PART));
      }}
    >
      <div className="flex flex-wrap items-end gap-2">
        {field("description", "Peça", "min-w-0 flex-1 basis-56")}
        {field("quantity", "Quantidade", "w-28")}
        {field("unitPrice", "Preço (€)", "w-28")}
        {field("vatRate", "IVA (%)", "w-24")}
        <button
          type="submit"
          disabled={pending || !part.description.trim() || !part.unitPrice.trim()}
          className={SECONDARY}
        >
          {pending ? "A guardar..." : "Acrescentar peça"}
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}

export function NoteForm({ workOrderId }: { workOrderId: string }) {
  const { run, pending, error } = useJourneyAction();
  const [note, setNote] = useState("");

  return (
    <form
      className="mt-3"
      onSubmit={(event) => {
        event.preventDefault();
        run(addWorkOrderNoteAction, { workOrderId, note }, () => setNote(""));
      }}
    >
      <div className="flex flex-wrap items-end gap-2">
        <label className="min-w-0 flex-1 basis-64 text-sm font-medium text-slate-700">
          Nova nota
          <textarea
            value={note}
            rows={1}
            maxLength={1000}
            placeholder="Por exemplo: cliente autorizou a troca das pastilhas"
            onChange={(event) => setNote(event.target.value)}
            className={INPUT}
          />
        </label>
        <button type="submit" disabled={pending || !note.trim()} className={PRIMARY}>
          {pending ? "A guardar..." : "Acrescentar"}
        </button>
      </div>
      <ErrorText>{error}</ErrorText>
    </form>
  );
}
