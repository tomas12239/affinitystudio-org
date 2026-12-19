export const runtime = "nodejs";

import {
  verifyWhopWebhookSignature,
  type WhopWebhookEvent,
} from "@/lib/payment/whop";
import { handleWhopWebhook } from "@/services/whop-order";

export async function POST(req: Request) {
  const rawBody = await req.text();
  let event: WhopWebhookEvent;
  try {
    event = await verifyWhopWebhookSignature(rawBody, {
      webhookId: req.headers.get("webhook-id"),
      webhookTimestamp: req.headers.get("webhook-timestamp"),
      webhookSignature: req.headers.get("webhook-signature"),
    });
  } catch (error) {
    console.warn("[Whop][Webhook] signature rejected", error);
    return Response.json(
      { error: "invalid_webhook_signature" },
      { status: 401 },
    );
  }

  try {
    const result = await handleWhopWebhook(event);
    return Response.json({
      ok: true,
      event_id: event.id,
      event_type: event.type,
      ...result,
    });
  } catch (error) {
    console.error("[Whop][Webhook] processing failed", {
      eventId: event.id,
      eventType: event.type,
      message: error instanceof Error ? error.message : String(error),
    });
    return Response.json(
      { error: "webhook_processing_failed" },
      { status: 500 },
    );
  }
}
