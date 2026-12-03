import { getUserUuid } from "@/services/user";
import {
  annualStorageReady,
  billingStripe,
  releaseAnnual,
} from "./annual-change";
import { latestChange, withBillingLock, billingDb } from "./annual-store";
import { getTableName } from "@/models/db";
import { stripeId } from "@/lib/billing/annual-policy";

// Serialize existing cancel/retention routes with annual changes; preserve their responses.
export async function withAnnualAwareAction(
  req: Request,
  action: "cancel" | "retain",
  handler: () => Promise<Response>,
) {
  if (!annualStorageReady()) return handler();
  if (req.headers.get("origin") !== new URL(req.url).origin)
    return Response.json({ error: "Invalid origin" }, { status: 403 });
  const user = await getUserUuid();
  if (!user)
    return Response.json({ error: "Authentication required" }, { status: 401 });
  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.clone().json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
      return Response.json({ error: "Invalid request" }, { status: 400 });
    body = parsed as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }
  if (
    typeof body.reason !== "string" ||
    ![
      "too_expensive",
      "unused",
      "missing_features",
      "technical_issues",
      "other",
    ].includes(body.reason)
  )
    return Response.json(
      { error: "Invalid cancellation reason" },
      { status: 400 },
    );
  const subId =
    typeof body.subscriptionId === "string" ? body.subscriptionId : "";
  if (!subId.startsWith("sub_")) return handler();
  try {
    return await withBillingLock(`user:${user}`, async () => {
      const c = await latestChange(subId);
      if (c) {
        if (c.user_uuid !== user)
          return Response.json(
            { error: "Subscription not found" },
            { status: 404 },
          );
        if (
          c.mode === "immediate" &&
          ["submitting", "awaiting_payment", "review"].includes(c.state)
        )
          throw new Error("CHANGE_IN_PROGRESS");
        if (action === "retain" && c.state !== "cancelled")
          return Response.json(
            {
              error:
                "Please resolve your annual switch before applying a retention offer.",
            },
            { status: 409 },
          );
        if (
          action === "cancel" &&
          ["scheduled", "submitting", "cancel_requested"].includes(c.state)
        ) {
          const stripe = billingStripe();
          const current = await stripe.subscriptions.retrieve(subId);
          if (current.items.data[0]?.price.id === c.to_plan.price_id) {
            if (current.schedule) {
              const scheduled = await stripe.subscriptionSchedules.retrieve(
                stripeId(current.schedule),
              );
              if (scheduled.metadata?.annual_change_id !== c.id)
                throw new Error("SCHEDULE_CONFLICT");
              await stripe.subscriptionSchedules.release(
                scheduled.id,
                {},
                { idempotencyKey: `phototea-annual:${c.id}:release-active` },
              );
            }
            // Keep the change pending: annual invoice may still settle later.
          } else await releaseAnnual(c);
        }
        if (action === "cancel" && c.state === "review")
          return Response.json(
            {
              error:
                "Your billing change needs review. Please contact support.",
            },
            { status: 409 },
          );
        if (action === "cancel" && c.state === "applied") {
          const stripe = billingStripe();
          const sub = await stripe.subscriptions.retrieve(subId);
          if (sub.schedule) {
            const schedule = await stripe.subscriptionSchedules.retrieve(
              stripeId(sub.schedule),
            );
            if (schedule.metadata?.annual_change_id !== c.id)
              throw new Error("SCHEDULE_CONFLICT");
            await stripe.subscriptionSchedules.release(
              schedule.id,
              {},
              { idempotencyKey: `phototea-annual:${c.id}:release-active` },
            );
          }
        }
      }
      return handler();
    });
  } catch (error) {
    console.error("subscription action blocked", {
      subId,
      action,
      message: error instanceof Error ? error.message : "unknown",
    });
    return Response.json(
      {
        error:
          "Your subscription is being updated. Please refresh Billing and try again.",
      },
      { status: 409 },
    );
  }
}
export async function assertNoStripeSubscription(user: string) {
  const { data, error } = await billingDb()
    .from(getTableName("orders"))
    .select("sub_id,payment_provider,subscription_status")
    .eq("user_uuid", user)
    .eq("status", "paid")
    .in("interval", ["month", "year"]);
  if (error) throw error;
  if (
    (data || []).some(
      (o) =>
        o.payment_provider !== "stripe" &&
        !["cancelled", "expired"].includes(o.subscription_status || ""),
    )
  )
    throw new Error(
      "You already have a subscription. Manage your plan in Billing.",
    );
  if ((data || []).some((o) => o.sub_id?.startsWith("manual_test_")))
    throw new Error("This preview account has no real Stripe subscription.");
  const ids = [
    ...new Set(
      (data || [])
        .filter((o) => o.payment_provider === "stripe")
        .map((o) => o.sub_id)
        .filter(Boolean),
    ),
  ] as string[];
  const stripe = billingStripe();
  for (const id of ids) {
    const sub = await stripe.subscriptions.retrieve(id);
    if (!["canceled", "incomplete_expired"].includes(sub.status))
      throw new Error(
        "You already have a subscription. Manage your plan in Billing.",
      );
  }
}
