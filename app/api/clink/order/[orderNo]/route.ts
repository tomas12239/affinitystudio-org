export const runtime = "nodejs";

import { getClinkCheckoutSession } from "@/lib/payment/clink";
import { findOrderByOrderNo } from "@/models/order";
import { getUserUuid } from "@/services/user";

export async function GET(
  _req: Request,
  context: { params: Promise<{ orderNo: string }> },
) {
  const userUuid = await getUserUuid();
  if (!userUuid) {
    return Response.json({ error: "Authentication required" }, { status: 401 });
  }
  const { orderNo } = await context.params;
  const order = await findOrderByOrderNo(orderNo);
  if (
    !order ||
    order.user_uuid !== userUuid ||
    order.payment_provider !== "clink"
  ) {
    return Response.json({ error: "Order not found" }, { status: 404 });
  }

  let remoteStatus: string | undefined;
  if (order.status !== "paid" && order.clink_session_id) {
    try {
      const session = await getClinkCheckoutSession(order.clink_session_id);
      if (
        session.sessionId === order.clink_session_id &&
        (!session.merchantReferenceId ||
          session.merchantReferenceId === order.order_no)
      ) {
        remoteStatus = session.status;
      }
    } catch (error) {
      console.warn("[Clink][Order] status sync failed", {
        orderNo: order.order_no,
        message: error instanceof Error ? error.message : "unknown error",
      });
    }
  }

  return Response.json(
    {
      orderNo: order.order_no,
      paymentStatus: order.status,
      fulfillmentStatus: order.status === "paid" ? "fulfilled" : "pending",
      sessionStatus: remoteStatus || order.clink_status || "open",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
