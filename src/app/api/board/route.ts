import { NextResponse } from "next/server";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { getSessionContext } from "@/lib/session-context";
import { addDaysIso, startOfWeekIso, todayInTimeZone } from "@/lib/workshop-time";
import { listAppointmentsBetween } from "@/modules/appointments/repo";
import { capacityForRange } from "@/modules/planning/capacity";
import { listWorkSchedulesBetween } from "@/modules/planning/repo";

export async function GET(request: Request) {
  const context = await getSessionContext();
  if (!context) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!hasPermission(context.permissions, PERMISSIONS.APPOINTMENTS_READ)) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const url = new URL(request.url);
  const today = todayInTimeZone(context.timezone);
  const startDate = startOfWeekIso(url.searchParams.get("semana") ?? today);
  const endDate = addDaysIso(startDate, 6);
  const [appointments, schedules, capacity] = await Promise.all([
    listAppointmentsBetween(context, startDate, endDate),
    listWorkSchedulesBetween(context, startDate, endDate),
    capacityForRange(context, startDate, endDate),
  ]);

  return NextResponse.json({ startDate, endDate, appointments, schedules, capacity });
}
