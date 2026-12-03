import { createWaffoRefundTicket, isWaffoConfigured } from "@/lib/payment/waffo";
import { findOrderByOrderNo } from "@/models/order";
import { getUserUuid } from "@/services/user";

export async function POST(request: Request) {
  try {
    if (!isWaffoConfigured()) {
      return Response.json({ error: "Payment provider is unavailable" }, { status: 503 });
    }
    const userUuid = await getUserUuid();
    if (!userUuid) return Response.json({ error: "Authentication required" }, { status: 401 });
    const payload = await request.json();
    const orderNo = String(payload?.order_no || "");
    const reason = String(payload?.reason || "").trim();
    if (!orderNo || reason.length < 5 || reason.length > 500) {
      return Response.json({ error: "Invalid refund request" }, { status: 400 });
    }
    const order = await findOrderByOrderNo(orderNo);
    if (!order || order.user_uuid !== userUuid || order.payment_provider !== "waffo" || order.status !== "paid") {
      return Response.json({ error: "Order not found" }, { status: 404 });
    }
    const paymentId = order.provider_payment_id || order.provider_transaction_id;
    if (!paymentId?.startsWith("PAY_")) {
      return Response.json({ error: "Payment is not refundable yet" }, { status: 409 });
    }
    const result = await createWaffoRefundTicket({
      paymentId,
      reason,
      amountMinor: order.provider_charged_amount || order.amount,
      currency: order.currency,
      externalId: `refund-${order.order_no}-${Date.now()}`.slice(0, 128),
      orderNo: order.order_no,
    });
    return Response.json({ ok: true, ticket_id: result.ticket.id, status: result.ticket.status });
  } catch (error) {
    console.error("[Waffo][Refund] failed", error);
    return Response.json({ error: "Unable to request refund" }, { status: 500 });
  }
}
