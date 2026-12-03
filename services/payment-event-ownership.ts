import {
  findInitialSubscriptionOrder,
  findOrderByOrderNo,
} from "@/models/order";
import type { Order } from "@/types/order";

export type DodoEventOwnership =
  | { result: "owned"; order: Order }
  | { result: "unrelated"; reason: string }
  | { result: "owned_but_missing"; reason: string };

function normalize(value?: string | null) {
  return (value || "").trim().toLowerCase();
}

export function isCurrentDodoProject(project?: string | null) {
  const aliases = new Set(
    [
      "phototea",
      "seed-imagine",
      process.env.PAYMENT_PROJECT_SLUG,
      ...(process.env.PAYMENT_PROJECT_ALIASES || "").split(","),
    ]
      .map(normalize)
      .filter(Boolean),
  );
  return aliases.has(normalize(project));
}

export async function resolveDodoEventOwnership(params: {
  subscriptionId?: string | null;
  orderNo?: string | null;
  project?: string | null;
}): Promise<DodoEventOwnership> {
  const subscriptionId = params.subscriptionId || undefined;
  const orderNo = params.orderNo || undefined;

  if (subscriptionId) {
    const anchor = await findInitialSubscriptionOrder(subscriptionId, "dodo");
    if (anchor) return { result: "owned", order: anchor };
  }

  if (orderNo) {
    const order = await findOrderByOrderNo(orderNo);
    if (order) {
      if (order.payment_provider !== "dodo") {
        return {
          result: "owned_but_missing",
          reason: "Dodo metadata maps to an order owned by another provider",
        };
      }
      if (subscriptionId && order.sub_id && order.sub_id !== subscriptionId) {
        return {
          result: "owned_but_missing",
          reason: "Dodo metadata maps to a different subscription",
        };
      }
      return { result: "owned", order };
    }
  }

  if (isCurrentDodoProject(params.project)) {
    return {
      result: "owned_but_missing",
      reason: "AffinityStudio metadata is present but no local Dodo order exists",
    };
  }

  return {
    result: "unrelated",
    reason: "Dodo subscription and order are not present in this database",
  };
}
