export const runtime = "nodejs";

import { verifyClinkWebhook } from "@/lib/payment/clink";
import {
  claimClinkWebhookEvent,
  completeClinkWebhookEvent,
  failClinkWebhookEvent,
} from "@/models/clink-payment";
import {
  parseClinkWebhookEvent,
  processClinkWebhookEvent,
} from "@/services/clink-payment";

export async function POST(req: Request) {
  const rawBody = await req.text();
  const verified = verifyClinkWebhook({
    rawBody,
    timestamp: req.headers.get("x-clink-timestamp"),
    signature: req.headers.get("x-clink-signature"),
    signType: req.headers.get("x-clink-signtype"),
  });
  if (!verified) {
    return Response.json({ error: "Invalid Clink signature" }, { status: 401 });
  }

  let event;
  try {
    event = parseClinkWebhookEvent(rawBody);
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Invalid Clink event" },
      { status: 422 },
    );
  }

  let claimed = false;
  try {
    claimed = await claimClinkWebhookEvent({
      id: event.id,
      type: event.type,
      created: event.created,
      payload: event,
    });
    if (!claimed) return Response.json({ ok: true, duplicate: true });

    await processClinkWebhookEvent(event);
    await completeClinkWebhookEvent(event.id);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("[Clink][Webhook] processing failed", {
      eventId: event.id,
      eventType: event.type,
      message: error instanceof Error ? error.message : "unknown error",
    });
    if (claimed) {
      try {
        await failClinkWebhookEvent(event.id, error);
      } catch (markError) {
        console.error("[Clink][Webhook] failed to record failure", {
          eventId: event.id,
          message:
            markError instanceof Error ? markError.message : "unknown error",
        });
      }
    }
    return Response.json({ error: "Clink webhook processing failed" }, { status: 500 });
  }
}
