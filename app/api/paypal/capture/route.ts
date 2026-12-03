import { capturePayPalOrder, getPayPalOrder } from "@/lib/payment/paypal";
import { respData, respErr } from "@/lib/resp";
import { findOrderByOrderNo } from "@/models/order";
import { handlePayPalOrder } from "@/services/order";

function assertCompletedPayPalCapture(payment: any) {
  const capture = payment?.purchase_units?.[0]?.payments?.captures?.[0];
  if (payment?.purchase_units && capture?.status !== "COMPLETED") {
    throw new Error(`PayPal capture was not completed: ${capture?.status || payment?.status || "unknown"}`);
  }
  if (payment.status !== "COMPLETED") {
    throw new Error("PayPal payment was not completed");
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const orderNo = url.searchParams.get("order_no");
  const paypalOrderId = url.searchParams.get("token");
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || url.origin;
  const failUrl = process.env.NEXT_PUBLIC_PAY_FAIL_URL || `${baseUrl}/pricing`;
  try {
    if (!orderNo || !paypalOrderId) throw new Error("missing PayPal order data");
    const payment = await capturePayPalOrder(paypalOrderId);
    assertCompletedPayPalCapture(payment);
    await handlePayPalOrder(orderNo, payment);
    return Response.redirect(process.env.NEXT_PUBLIC_PAY_SUCCESS_URL || `${baseUrl}/my-orders`, 303);
  } catch (error) {
    console.error("PayPal capture failed", error);
    return Response.redirect(failUrl, 303);
  }
}

export async function POST(req: Request) {
  try {
    const { order_id } = await req.json();
    if (!order_id) return respErr("missing PayPal order id");

    const paypalOrder = await getPayPalOrder(String(order_id));
    const orderNo = paypalOrder.purchase_units?.[0]?.custom_id
      || paypalOrder.purchase_units?.[0]?.reference_id;
    if (!orderNo) throw new Error("PayPal order is not linked to a local order");

    const order = await findOrderByOrderNo(String(orderNo));
    if (!order || order.paypal_order_id !== order_id || order.payment_provider !== "paypal") {
      throw new Error("PayPal order linkage mismatch");
    }

    const payment = paypalOrder.status === "COMPLETED"
      ? paypalOrder
      : await capturePayPalOrder(String(order_id));
    assertCompletedPayPalCapture(payment);
    await handlePayPalOrder(order.order_no, payment);
    return respData({ order_no: order.order_no, status: payment.status });
  } catch (error: any) {
    console.error("PayPal card capture failed", error);
    return respErr(error.message || "PayPal capture failed");
  }
}
