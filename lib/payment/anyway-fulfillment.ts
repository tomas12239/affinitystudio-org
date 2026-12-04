import {
  assertAnywayOrganization,
  fetchAnywayCheckoutSession,
  fetchAnywayOrder,
  getAnywayApiKey,
  getAnywayProductConfig,
  type AnywayVerifiedOrder,
} from "@/lib/payment/anyway";
import { parseCheckoutAttemptDetail } from "@/lib/payment/checkout-attempt";
import {
  claimOrderPaidFromAnywayAtomically,
  findOrderByProviderTransactionId,
} from "@/models/order";
import { updateAffiliateForOrder } from "@/services/affiliate";
import { updateCreditForOrder } from "@/services/credit";
import type { Order } from "@/types/order";

function toIso(value: string | undefined, fallback = new Date().toISOString()) {
  return value && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString()
    : fallback;
}

function resolveRemoteProductId(remote: AnywayVerifiedOrder): string {
  return remote.product?.id || remote.product?.productId || remote.productId || "";
}

export function assertRemoteAnywayOrderMatches(
  order: Order,
  remote: AnywayVerifiedOrder,
) {
  if (String(remote.status || "").toUpperCase() !== "PAID") {
    throw new Error(
      `Anyway Merchant API order is not PAID (${remote.status || "unknown"})`,
    );
  }
  assertAnywayOrganization(remote.orgId);

  // Strict integer-cents verification: never confuse /v1/orders decimal `amount` with cents.
  if (
    !Number.isSafeInteger(remote.amountCents) ||
    remote.amountCents !== order.amount
  ) {
    throw new Error("Anyway Merchant API order amountCents mismatch");
  }
  if (
    !remote.currency ||
    remote.currency.toLowerCase() !== order.currency.toLowerCase()
  ) {
    throw new Error("Anyway Merchant API order currency mismatch");
  }
  if (remote.merchantReference !== order.order_no) {
    throw new Error("Anyway Merchant API merchant reference mismatch");
  }

  const expectedProductId =
    order.anyway_product_id ||
    getAnywayProductConfig(order.product_id || "").productId;
  const remoteProductId = resolveRemoteProductId(remote);
  if (expectedProductId && remoteProductId && remoteProductId !== expectedProductId) {
    throw new Error("Anyway Merchant API order product mismatch");
  }

  const detail = parseCheckoutAttemptDetail(order);
  const expectedSessionId =
    typeof detail.anyway_checkout_session_id === "string"
      ? detail.anyway_checkout_session_id
      : "";
  if (
    expectedSessionId &&
    remote.checkoutSessionId &&
    remote.checkoutSessionId !== expectedSessionId
  ) {
    throw new Error("Anyway Merchant API checkout session mismatch");
  }
}

export async function fulfillVerifiedAnywayInitialOrder({
  order,
  remote,
  eventId,
  paidDetail,
}: {
  order: Order;
  remote: AnywayVerifiedOrder;
  eventId: string;
  paidDetail?: string;
}): Promise<{ fulfilled: boolean; order: Order }> {
  const remoteOrderId = remote.orderId || remote.id || "";
  if (!remoteOrderId) {
    throw new Error("Anyway order ID is missing");
  }

  const existingByTx = await findOrderByProviderTransactionId(remoteOrderId);
  if (existingByTx && existingByTx.order_no !== order.order_no) {
    throw new Error("Anyway transaction belongs to another order");
  }

  const paidAt = toIso(remote.updatedAt || remote.createdAt);
  const isOneTime = order.interval === "one-time";
  const subscriptionId =
    remote.subscriptionId || remote.providerSubscriptionId || order.sub_id || "";

  const updatePatch: Partial<Order> = {
    status: "paid",
    anyway_order_id: remoteOrderId,
    anyway_status: "paid",
    anyway_payment_link_id: remote.paymentLinkId || order.anyway_payment_link_id,
    provider_transaction_id: remoteOrderId,
    provider_event_id: eventId,
    paid_at: paidAt,
    paid_email: remote.customerEmail || order.user_email,
    paid_detail: paidDetail || JSON.stringify(remote),
    order_type: isOneTime ? "one_time" : "subscription_initial",
  };

  if (!isOneTime) {
    if (subscriptionId) updatePatch.sub_id = subscriptionId;
    updatePatch.subscription_status = "active";
    updatePatch.cancel_at_period_end = false;
  }

  // Atomic barrier #1: only one concurrent caller can transition status from non-paid to paid.
  const claimed = await claimOrderPaidFromAnywayAtomically(
    order.order_no,
    updatePatch,
  );
  if (!claimed) {
    return { fulfilled: false, order };
  }

  // Atomic barrier #2: updateCreditForOrder uses deterministic UNIQUE trans_no + DB trigger guard.
  if (claimed.credits > 0) {
    await updateCreditForOrder(claimed);
  }
  await updateAffiliateForOrder(claimed);
  return { fulfilled: true, order: claimed };
}

/**
 * Authoritative return-page reconciliation:
 * If a buyer returns to /pay-success/[orderNo] before the async webhook arrives,
 * query GET /v1/checkout-sessions/{id} -> GET /v1/orders/{orderId} and fulfill
 * ONLY when Anyway Merchant API authoritatively confirms status === "PAID".
 */
export async function reconcileAnywayOrderOnReturn(order: Order): Promise<Order> {
  if (
    order.payment_provider !== "anyway" ||
    order.status === "paid" ||
    order.status === "refunded" ||
    order.status === "deleted" ||
    !getAnywayApiKey()
  ) {
    return order;
  }

  const detail = parseCheckoutAttemptDetail(order);
  const sessionId =
    typeof detail.anyway_checkout_session_id === "string"
      ? detail.anyway_checkout_session_id
      : "";
  if (!sessionId) return order;

  try {
    const session = await fetchAnywayCheckoutSession(sessionId);
    const orderId = (session.orderId || "").trim();
    if (!orderId) {
      // Never treat Checkout Session COMPLETE alone as payment proof.
      return order;
    }

    const remote = await fetchAnywayOrder(orderId);
    if (String(remote.status || "").toUpperCase() !== "PAID") {
      return order;
    }

    assertRemoteAnywayOrderMatches(order, remote);
    const result = await fulfillVerifiedAnywayInitialOrder({
      order,
      remote,
      eventId: `return_reconcile:${orderId}`,
    });
    return result.order;
  } catch (error) {
    console.error("[Anyway][ReturnReconcile] skipped or deferred:", {
      orderNo: order.order_no,
      message: error instanceof Error ? error.message : String(error),
    });
    return order;
  }
}
