import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { resolveWebhookSecret } from "@/modules/integrations/settings";
import { verifyWebhookSignature } from "@/modules/integrations/webhook";
import { insertIntegrationError } from "@/modules/billing/repo";
import { processBillingWebhook } from "@/modules/billing/service";

const webhookSchema = z.object({
  event_id: z.string().trim().min(1),
  type: z.string().trim().min(1),
  external_id: z.string().trim().min(1).nullable().optional(),
  status: z.string().trim().min(1).nullable().optional(),
});

export async function POST(request: Request) {
  const body = await request.text();
  const workshopId = request.headers.get("x-garavio-workshop")?.trim() ?? "";
  const signature = request.headers.get("x-garavio-signature");

  const workshop = await prisma.workshop.findUnique({ where: { id: workshopId } });
  if (!workshop || !workshop.active) {
    return NextResponse.json({ error: "Oficina do webhook inválida." }, { status: 400 });
  }

  const secret = await resolveWebhookSecret(workshop.id);
  if (!secret) {
    return NextResponse.json(
      {
        error:
          "Os webhooks de faturação não estão ativos: configure o segredo em Integrações.",
      },
      { status: 503 },
    );
  }

  if (!verifyWebhookSignature(secret, body, signature)) {
    return NextResponse.json({ error: "Assinatura do webhook inválida." }, { status: 401 });
  }

  const context = {
    workshopId: workshop.id,
    schemaName: workshop.schemaName,
  };

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(body);
  } catch {
    await insertIntegrationError(context, {
      source: "webhook",
      entityType: "billing_webhook",
      entityId: null,
      message: "O webhook não contém JSON válido.",
      detailsJson: body.slice(0, 2000),
    });
    return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
  }

  const parsed = webhookSchema.safeParse(parsedJson);
  if (!parsed.success) {
    await insertIntegrationError(context, {
      source: "webhook",
      entityType: "billing_webhook",
      entityId: null,
      message: "O webhook não tem os campos obrigatórios.",
      detailsJson: body.slice(0, 2000),
    });
    return NextResponse.json({ error: "Payload do webhook inválido." }, { status: 400 });
  }

  const result = await processBillingWebhook(context, {
    eventId: parsed.data.event_id,
    eventType: parsed.data.type,
    externalId: parsed.data.external_id ?? null,
    status: parsed.data.status ?? null,
    payloadJson: body,
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: 400 });
  }
  return NextResponse.json({
    duplicated: result.duplicated,
    issued: "issued" in result ? result.issued : false,
  });
}
