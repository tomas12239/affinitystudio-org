import {
  CreditsTransType,
  increaseCredits,
  updateCreditForOrder,
} from "./credit";
import {
  findOrderByOrderNo,
  updateOrderPayPalCapture,
  updateOrderStatus,
  updateOrderStripeSubscriptionLink,
} from "@/models/order";
import { getIsoTimestr, getOneYearLaterTimestr } from "@/lib/time";

import Stripe from "stripe";
import { updateAffiliateForOrder } from "./affiliate";

function stripeId(value: string | { id: string } | null | undefined) {
  return typeof value === "string" ? value : value?.id;
}

export async function handleOrderSession(
  session: Stripe.Checkout.Session,
  providerEventId?: string,
) {
  try {
    if (
      !session ||
      !session.metadata ||
      !session.metadata.order_no ||
      session.payment_status !== "paid"
    ) {
      throw new Error("invalid session");
    }

    const order_no = session.metadata.order_no;
    const paid_email =
      session.customer_details?.email || session.customer_email || "";
    const paid_detail = JSON.stringify(session);

    const order = await findOrderByOrderNo(order_no);
    if (!order || !["created", "deleted", "paid"].includes(order.status)) {
      throw new Error("invalid order");
    }

    if (session.metadata.billing_policy === "immediate_annual_v1") {
      const { fulfillAnnualPurchase } = await import("./billing/annual-purchase");
      await fulfillAnnualPurchase(session, order, providerEventId);
      await updateAffiliateForOrder(order);
      return;
    }
    const paid_at = getIsoTimestr();
    if (order.status === "created" || order.status === "deleted") {
      await updateOrderStatus(order_no, "paid", paid_at, paid_email, paid_detail);
    }

    const subscriptionId = stripeId(session.subscription);
    if (subscriptionId) {
      await updateOrderStripeSubscriptionLink(
        order_no,
        subscriptionId,
        stripeId(session.invoice),
        providerEventId,
      );
    }

    if (order.user_uuid) {
      if (order.credits > 0) {
        // increase credits for paied order
        await updateCreditForOrder(order);
      }

      // update affiliate for paied order
      await updateAffiliateForOrder(order);
    }

    console.log(
      "handle order session successed: ",
      order_no,
      paid_at,
      paid_email,
      paid_detail
    );
  } catch (e) {
    console.log("handle order session failed: ", e);
    throw e;
  }
}

export async function handlePayPalOrder(
  order_no: string,
  payment: Record<string, any>
) {
  const order = await findOrderByOrderNo(order_no);
  if (!order || !["created", "deleted", "paid"].includes(order.status)) {
    throw new Error("invalid order");
  }

  const paid_email = payment?.payer?.email_address || "";
  const capture = payment?.purchase_units?.[0]?.payments?.captures?.[0];
  if (payment?.purchase_units && capture?.status !== "COMPLETED") {
    throw new Error(`PayPal capture was not completed: ${capture?.status || payment?.status || "unknown"}`);
  }
  if (order.status === "created" || order.status === "deleted") {
    await updateOrderPayPalCapture(
      order_no,
      capture?.id || "",
      capture?.status || payment?.status || "COMPLETED",
      paid_email,
      JSON.stringify(payment)
    );
    await updateOrderStatus(order_no, "paid", getIsoTimestr(), paid_email, JSON.stringify(payment));
  }
  if (order.credits > 0) await updateCreditForOrder(order);
  await updateAffiliateForOrder(order);
}
