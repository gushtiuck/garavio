export const FINDING_DECISIONS = [
  { value: "aprovado", label: "O cliente aprova" },
  { value: "proxima_revisao", label: "Fica para a próxima revisão" },
  { value: "recusado", label: "O cliente recusa" },
] as const;

export type FindingDecision = (typeof FINDING_DECISIONS)[number]["value"];

export function isFindingDecision(value: string): value is FindingDecision {
  return FINDING_DECISIONS.some((item) => item.value === value);
}

export function findingDecisionLabel(decision: string | null) {
  return FINDING_DECISIONS.find((item) => item.value === decision)?.label ?? null;
}

/** O que o mecânico detetou no veículo para além do serviço marcado. */
export type Finding = {
  id: string;
  appointment_id: string;
  vehicle_id: string | null;
  customer_id: string | null;
  work_order_id: string | null;
  description: string;
  resolved_at: Date | null;
  created_at: Date;
  mechanic_name: string | null;
  plate: string;
  customer_name: string;
  decision: string | null;
  decision_notes: string | null;
};
