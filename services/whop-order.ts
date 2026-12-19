import {
  evaluateWhopProjectScope,
  findWhopProductByPlanId,
  findWhopProductByWhopProductId,
  type WhopWebhookEvent,
} from "@/lib/payment/whop";
import {
  findInitialSubscriptionOrder,
  findOrderByOrderNo,
  findOrderByProviderTransactionId,
  findOrderBySubId,
  insertOrder,
  updateLatestOrderSubscriptionLifecycle,
  updateOrderSubscriptionLifecycleByOrderNo,
  updateOrderWhopPayment,
} from "@/models/order";
import { updateAffiliateForOrder } from "@/services/affiliate";
import { updateCreditForOrder } from "@/services/credit";
import type { Order } from "@/types/order";

function toMinorUnits(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.round(value * 100);
  }
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    if (Number.isFinite(n)) return Math.round(n * 100);
  }
  return fallback;
}

function resolveMetadata(data: Record<string, any>): Record<string, any> {
  return (
    (data?.metadata && typeof data.metadata === "object"
      ? data.metadata
      : null) ||
    (data?.checkout_configuration?.metadata &&
    typeof data.checkout_configuration.metadata === "object"
      ? data.checkout_configuration.metadata
      : null) ||
    (data?.membership?.metadata && typeof data.membership.metadata === "object"
      ? data.membership.metadata
      : null) ||
    {}
  );
}

function resolveMembershipId(data: Record<string, any>): string | undefined {
  return (
    data?.membership?.id ||
    data?.membership_id ||
    (typeof data?.id === "string" && data.id.startsWith("mem_")
      ? data.id
      : undefined)
  );
}

function resolveBuyerEmail(data: Record<string, any>): string {
  return (
    data?.user?.email ||
    data?.member?.email ||
    data?.billing_email ||
    data?.email ||
    ""
  );
}

function unixSeconds(value?: string | number | null): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value > 1e12 ? Math.floor(value / 1000) : Math.floor(value);
  }
  if (typeof value === "string" && value.trim()) {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? Math.floor(ms / 1000) : undefined;
  }
  return undefined;
}

function computeNextExpiryIso(
  interval: string | undefined,
  validMonths: number | undefined,
  baseIso: string,
): string {
  if (interval === "one-time") return "9999-12-31T23:59:59.999Z";
  const base = new Date(Date.parse(baseIso) || Date.now());
  base.setMonth(
    base.getMonth() + (validMonths || (interval === "year" ? 12 : 1)),
  );
  return base.toISOString();
}

export async function handleWhopWebhook(
  event: WhopWebhookEvent,
): Promise<{ ignored?: boolean; reason?: string; orderNo?: string }> {
  const data = event.data || {};
  const metadata = resolveMetadata(data);
  const projectSlug = (
    process.env.PAYMENT_PROJECT_SLUG || "affinitystudio-org"
  ).trim();

  const scope = evaluateWhopProjectScope(
    metadata,
    projectSlug,
    "affinitystudio.org",
  );
  if (!scope.allowed) {
    return { ignored: true, reason: scope.reason };
  }

  const orderNo =
    typeof metadata.orderNo === "string" ? metadata.orderNo.trim() : "";
  const membershipId = resolveMembershipId(data);
  const planId = data?.plan?.id || data?.plan_id || data?.variant?.id;
  const whopProductId = data?.product?.id || data?.product_id;
  const catalogMatch =
    findWhopProductByPlanId(planId) ||
    findWhopProductByWhopProductId(whopProductId);

  if (!orderNo && !membershipId && !catalogMatch) {
    return { ignored: true, reason: "unmatched_product" };
  }

  if (event.type === "payment.succeeded") {
    const paymentId = String(data.id || event.id);
    const existingByTx = await findOrderByProviderTransactionId(paymentId);
    if (existingByTx && existingByTx.status === "paid") {
      return {
        ignored: true,
        reason: "duplicate_payment",
        orderNo: existingByTx.order_no,
      };
    }

    let original: Order | undefined;
    if (orderNo) {
      original = await findOrderByOrderNo(orderNo);
    }
    if (!original && membershipId) {
      original =
        (await findInitialSubscriptionOrder(membershipId, "whop")) ||
        (await findOrderBySubId(membershipId));
    }
    if (!original) {
      return { ignored: true, reason: "order_not_found" };
    }

    const paidAt =
      data.paid_at ||
      data.created_at ||
      event.timestamp ||
      new Date().toISOString();
    const paidEmail = resolveBuyerEmail(data) || original.user_email;
    const isSubscription =
      original.interval === "month" || original.interval === "year";

    if (original.status !== "paid") {
      const expiredAt = computeNextExpiryIso(
        original.interval,
        original.valid_months,
        paidAt,
      );
      const updated = await updateOrderWhopPayment(original.order_no, {
        providerTransactionId: paymentId,
        providerEventId: event.id,
        whopMembershipId: isSubscription ? membershipId : undefined,
        status: "paid",
        paidAt,
        paidEmail,
        paidDetail: JSON.stringify(event),
        subscriptionStatus: isSubscription ? "active" : undefined,
        subTimes: isSubscription ? 1 : undefined,
      });

      if (isSubscription) {
        await updateOrderSubscriptionLifecycleByOrderNo(original.order_no, {
          subscription_status: "active",
          cancel_at_period_end: false,
          provider_event_id: event.id,
          sub_period_start: unixSeconds(paidAt),
          sub_period_end: unixSeconds(expiredAt),
          expired_at: expiredAt,
        });
      }

      if (updated.credits > 0) {
        await updateCreditForOrder(updated);
      }
      await updateAffiliateForOrder(updated);
      return { orderNo: updated.order_no };
    }

    if (isSubscription) {
      const subId = membershipId || original.sub_id;
      const anchor =
        (subId ? await findInitialSubscriptionOrder(subId, "whop") : undefined) ||
        original;
      const nextSubTimes =
        Math.max(anchor.sub_times || 1, original.sub_times || 1) + 1;
      const renewalOrderNo = `whop-renewal-${paymentId}`;
      let renewal = await findOrderByOrderNo(renewalOrderNo);
      const expiredAt = computeNextExpiryIso(
        anchor.interval,
        anchor.valid_months,
        paidAt,
      );

      if (!renewal) {
        const renewalAmount = toMinorUnits(
          data.total ?? data.subtotal ?? data.usd_total,
          anchor.amount,
        );
        renewal = {
          order_no: renewalOrderNo,
          created_at: paidAt,
          user_uuid: anchor.user_uuid,
          user_email: paidEmail,
          amount: renewalAmount,
          interval: anchor.interval,
          expired_at: expiredAt,
          status: "paid",
          credits: anchor.credits,
          currency: String(
            data.currency || anchor.currency || "usd",
          ).toLowerCase(),
          product_id: anchor.product_id,
          product_name: anchor.product_name,
          valid_months: anchor.valid_months,
          payment_provider: "whop",
          sub_id: subId,
          sub_times: nextSubTimes,
          order_type: "subscription_renewal",
          renewal_of_order_no: anchor.order_no,
          provider_transaction_id: paymentId,
          provider_event_id: event.id,
          subscription_status: "renewed",
          sub_period_start: unixSeconds(paidAt),
          sub_period_end: unixSeconds(expiredAt),
          paid_at: paidAt,
          paid_email: paidEmail,
          paid_detail: JSON.stringify(event),
          order_detail: JSON.stringify({ provider: "whop", event_id: event.id }),
        };
        try {
          await insertOrder(renewal);
        } catch (err) {
          renewal = await findOrderByOrderNo(renewalOrderNo);
          if (!renewal) throw err;
        }
      }

      if (renewal.credits > 0) {
        await updateCreditForOrder(renewal);
      }
      if (subId) {
        await updateLatestOrderSubscriptionLifecycle(subId, {
          subscription_status: "active",
          cancel_at_period_end: false,
          provider_event_id: event.id,
          sub_period_start: unixSeconds(paidAt),
          sub_period_end: unixSeconds(expiredAt),
          expired_at: expiredAt,
        });
      }
      return { orderNo: renewal.order_no };
    }

    return {
      ignored: true,
      reason: "already_paid",
      orderNo: original.order_no,
    };
  }

  if (
    event.type === "membership.activated" ||
    event.type === "membership.deactivated" ||
    event.type === "membership.cancel_at_period_end_changed"
  ) {
    const target =
      (orderNo ? await findOrderByOrderNo(orderNo) : undefined) ||
      (membershipId ? await findOrderBySubId(membershipId) : undefined);
    if (!target) {
      return { ignored: true, reason: "membership_order_not_found" };
    }

    const isCanceled = event.type === "membership.deactivated";
    const cancelAtPeriodEnd =
      event.type === "membership.cancel_at_period_end_changed"
        ? Boolean(data.cancel_at_period_end)
        : false;
    const status = isCanceled
      ? "cancelled"
      : cancelAtPeriodEnd
        ? "cancel_scheduled"
        : "active";

    await updateOrderSubscriptionLifecycleByOrderNo(target.order_no, {
      subscription_status: status,
      cancel_at_period_end: cancelAtPeriodEnd,
      cancellation_source: isCanceled || cancelAtPeriodEnd ? "whop" : undefined,
      cancelled_at: isCanceled ? new Date().toISOString() : undefined,
      provider_event_id: event.id,
    });
    return { orderNo: target.order_no };
  }

  return { ignored: true, reason: `unhandled_event:${event.type}` };
}
