import { isAppointmentStatus } from "@/lib/appointments";
import { isPeriod } from "@/lib/workshop-time";

export { isAppointmentStatus };

export function isPeriodSafe(value: string) {
  return isPeriod(value);
}
