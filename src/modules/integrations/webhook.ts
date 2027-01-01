import { createHmac, timingSafeEqual } from "node:crypto";

export function billingWebhookSecret() {
  return process.env.BILLING_WEBHOOK_SECRET?.trim() || "";
}

export function billingWebhookConfigured() {
  return billingWebhookSecret().length > 0;
}

export async function workshopWebhookConfigured(workshopId: string) {
  const { resolveWebhookSecret } = await import(
    "@/modules/integrations/settings"
  );
  return (await resolveWebhookSecret(workshopId)).length > 0;
}

export function signWebhookBody(secret: string, body: string) {
  return createHmac("sha256", secret).update(body).digest("hex");
}

export function verifyWebhookSignature(
  secret: string,
  body: string,
  signature: string | null,
) {
  if (!secret || !signature) {
    return false;
  }
  const expected = Buffer.from(signWebhookBody(secret, body));
  const received = Buffer.from(signature.trim());
  return expected.length === received.length && timingSafeEqual(expected, received);
}
