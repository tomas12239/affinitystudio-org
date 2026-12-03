"use client";

import type { CheckoutAttemptProvider } from "./checkout-attempt";

export type RecoveredCheckoutData = {
  order_no?: string;
  public_key?: string;
  session_id?: string;
  checkout_url?: string;
  approval_url?: string;
  order_id?: string;
  subscription_id?: string;
  plan_id?: string;
  interval?: string;
};

const RECOVERY_DELAYS_MS = [800, 1_000, 1_300, 1_700, 2_200];

function wait(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export async function recoverCheckoutAttempt({
  checkoutAttemptId,
  provider,
  productId,
}: {
  checkoutAttemptId: string;
  provider: CheckoutAttemptProvider;
  productId: string;
}): Promise<RecoveredCheckoutData | undefined> {
  for (const delayMs of RECOVERY_DELAYS_MS) {
    await wait(delayMs);

    try {
      const response = await fetch("/api/payment-attempt/recover", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          checkout_attempt_id: checkoutAttemptId,
          provider,
          product_id: productId,
        }),
        cache: "no-store",
      });
      const payload = await response.json() as {
        code?: number;
        data?: RecoveredCheckoutData;
      };

      if (response.ok && payload.code === 0 && payload.data) {
        return payload.data;
      }

      if (response.status !== 202 && response.status !== 404) {
        return undefined;
      }
    } catch {
      // The recovery request can fail on the same weak connection. Keep polling.
    }
  }

  return undefined;
}
