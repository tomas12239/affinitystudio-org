export const runtime = "nodejs";

import {
  normalizeCheckoutAttemptId,
  parseCheckoutAttemptDetail,
  type CheckoutAttemptProvider,
} from "@/lib/payment/checkout-attempt";
import { findOrderByCheckoutAttemptId } from "@/models/order";
import { getUserUuid } from "@/services/user";
import type { Order } from "@/types/order";

function jsonResponse(
  code: number,
  message: string,
  status: number,
  data?: Record<string, unknown>,
) {
  return Response.json(
    { code, message, data },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function getString(value: unknown) {
  return typeof value === "string" && value ? value : undefined;
}

function getRecoveredData(
  order: Order,
  provider: CheckoutAttemptProvider,
) {
  const detail = parseCheckoutAttemptDetail(order);

  if (provider === "stripe") {
    if (!order.stripe_session_id) return undefined;
    const checkoutUrl = getString(detail.checkout_url);
    if (!checkoutUrl) return undefined;
    return {
      order_no: order.order_no,
      public_key: process.env.STRIPE_PUBLIC_KEY,
      session_id: order.stripe_session_id,
      checkout_url: checkoutUrl,
    };
  }

  if (provider === "dodo") {
    const checkoutUrl = getString(detail.checkout_url);
    if (!order.dodo_checkout_session_id || !checkoutUrl) return undefined;
    return {
      order_no: order.order_no,
      session_id: order.dodo_checkout_session_id,
      checkout_url: checkoutUrl,
    };
  }

  if (provider === "anyway" || provider === "whop") {
    const checkoutUrl = getString(detail.checkout_url);
    if (!checkoutUrl) return undefined;
    return { order_no: order.order_no, session_id: order.provider_transaction_id || order.order_no, checkout_url: checkoutUrl };
  }

  const approvalUrl =
    getString(detail.approval_url) || getString(detail.approvalUrl);
  const subscriptionId =
    order.sub_id || getString(detail.subscription_id);
  const paymentOrder = order as Order & { paypal_order_id?: string };
  const orderId =
    paymentOrder.paypal_order_id ||
    getString(detail.order_id) ||
    getString(detail.id);

  if (!approvalUrl || (!subscriptionId && !orderId)) return undefined;

  return {
    order_no: order.order_no,
    approval_url: approvalUrl,
    order_id: orderId,
    subscription_id: subscriptionId,
    plan_id: getString(detail.plan_id),
    interval: order.interval,
  };
}

export async function POST(req: Request) {
  try {
    const input = await req.json() as Record<string, unknown>;
    const checkoutAttemptId = normalizeCheckoutAttemptId(
      input.checkout_attempt_id,
    );
    const provider = input.provider;
    const productId =
      typeof input.product_id === "string" ? input.product_id : undefined;

    if (
      !checkoutAttemptId ||
      (provider !== "stripe" && provider !== "paypal" && provider !== "dodo" && provider !== "anyway" && provider !== "whop") ||
      !productId
    ) {
      return jsonResponse(-1, "invalid recovery request", 400);
    }

    const userUuid = await getUserUuid();
    if (!userUuid) {
      return jsonResponse(-1, "unauthorized", 401);
    }

    const order = await findOrderByCheckoutAttemptId(
      userUuid,
      checkoutAttemptId,
    );
    if (
      !order ||
      order.product_id !== productId ||
      ((order as Order & { payment_provider?: string }).payment_provider ||
        "stripe") !== provider
    ) {
      return jsonResponse(1, "checkout attempt not available yet", 404);
    }

    const data = getRecoveredData(order, provider);
    if (!data) {
      return jsonResponse(1, "checkout attempt is still processing", 202);
    }

    return jsonResponse(0, "ok", 200, data);
  } catch {
    return jsonResponse(-1, "checkout recovery failed", 500);
  }
}
