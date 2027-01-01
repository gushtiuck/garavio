import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { effectiveQuoteStatus } from "@/lib/quotes";
import { getSessionContext } from "@/lib/session-context";
import { todayInTimeZone } from "@/lib/workshop-time";
import { getCustomer } from "@/modules/customers/repo";
import { getVehicle } from "@/modules/vehicles/repo";
import { buildQuotePdf } from "@/modules/quotes/pdf";
import { getQuote, listQuoteLines, updateQuoteStatus } from "@/modules/quotes/repo";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const context = await getSessionContext();
  if (!context) {
    return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  }
  if (!hasPermission(context.permissions, PERMISSIONS.QUOTES_READ)) {
    return NextResponse.json({ error: "Sem permissão." }, { status: 403 });
  }

  const { id } = await params;
  const quote = await getQuote(context, id);
  if (!quote) {
    return NextResponse.json({ error: "Orçamento não encontrado." }, { status: 404 });
  }

  const status = effectiveQuoteStatus(
    quote.status,
    String(quote.valid_until),
    todayInTimeZone(context.timezone),
  );
  if (status === "expirado" && quote.status !== "expirado") {
    await updateQuoteStatus(context, quote.id, "expirado");
    quote.status = "expirado";
  } else {
    quote.status = status;
  }

  const [customer, vehicle, lines, workshop] = await Promise.all([
    getCustomer(context, quote.customer_id),
    getVehicle(context, quote.vehicle_id),
    listQuoteLines(context, quote.id),
    prisma.workshop.findUniqueOrThrow({
      where: { id: context.workshopId },
      select: {
        name: true,
        nif: true,
        address: true,
        postalCode: true,
        city: true,
        phone: true,
        email: true,
      },
    }),
  ]);

  const pdf = await buildQuotePdf({
    workshop,
    quote,
    customerName: customer?.name ?? "Cliente",
    customerNif: customer?.nif ?? null,
    plate: vehicle?.plate ?? "",
    vehicleLabel: [vehicle?.brand, vehicle?.model].filter(Boolean).join(" "),
    lines,
  });

  // Com `abrir`, o PDF abre no browser, pronto a imprimir, em vez de descarregar.
  const disposition = new URL(request.url).searchParams.has("abrir") ? "inline" : "attachment";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="${quote.number}.pdf"`,
    },
  });
}
