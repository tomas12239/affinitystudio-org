import { verifyWaffoWebhook } from "@/lib/payment/waffo";
import { handleWaffoEvent } from "@/services/waffo-order";

export async function POST(request: Request) {
  const rawBody = await request.text();
  let event;
  try {
    event = await verifyWaffoWebhook(rawBody, request.headers.get("x-waffo-signature"));
  } catch {
    return new Response("Invalid Waffo signature", { status: 401 });
  }
  try {
    await handleWaffoEvent(event);
    return new Response("OK", { status: 200 });
  } catch (error) {
    console.error("[Waffo webhook] failed", {
      eventId: event.id,
      eventType: event.eventType,
      error: error instanceof Error ? error.message : "unknown error",
    });
    return new Response("Waffo event processing failed", { status: 500 });
  }
}
