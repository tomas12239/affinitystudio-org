"use client";

import { CreditCard, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useAppContext } from "@/contexts/app";
import {
  createCheckoutAnalyticsContext,
  rememberPendingPurchase,
  trackAnalyticsEvent,
  type CheckoutAnalyticsContext,
} from "@/lib/analytics";
import { redirectToCheckout } from "@/lib/payment/checkout-return";
import { buildCheckoutExitReturnUrl } from "@/lib/payment/checkout-exit-return";
import { recoverCheckoutAttempt } from "@/lib/payment/checkout-recovery-client";
import { createCheckoutAttemptId } from "@/lib/payment/checkout-attempt";
import { PUBLIC_PAYMENT_PROVIDER_POLICY } from "@/lib/payment/provider-policy";
import { PAYMENT_ENTRY_VISIBILITY } from "@/lib/payment/checkout-visibility";

type DodoCheckoutResponse = {
  code?: number;
  message?: string;
  data?: {
    order_no?: string;
    session_id?: string;
    checkout_url?: string;
  };
};

export function DodoPricingCheckout({
  productId,
  amountMinor,
  currency,
  analyticsContext,
}: {
  productId: string;
  amountMinor: number;
  currency: string;
  analyticsContext?: CheckoutAnalyticsContext;
}) {
  const { user, setShowSignModal } = useAppContext();
  const [loading, setLoading] = useState(false);
  const attemptIdRef = useRef<string | null>(null);

  if (
    !PAYMENT_ENTRY_VISIBILITY.dodo ||
    !PUBLIC_PAYMENT_PROVIDER_POLICY.dodo
  ) return null;

  async function startCheckout() {
    if (!user) {
      setShowSignModal(true);
      return;
    }
    if (loading) return;

    const checkoutAttemptId = createCheckoutAttemptId("dodo");
    const cancelUrl = buildCheckoutExitReturnUrl({
      currentUrl: window.location.href,
      checkoutAttemptId,
      productId,
      provider: "dodo",
    });
    attemptIdRef.current = checkoutAttemptId;
    const checkoutAnalytics = createCheckoutAnalyticsContext({
      ...analyticsContext,
      product_id: productId,
      payment_method: "dodo",
    });

    setLoading(true);
    trackAnalyticsEvent("PaymentButtonClicked", checkoutAnalytics);

    try {
      const response = await fetch("/api/dodo/checkout/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: productId,
          checkout_attempt_id: checkoutAttemptId,
          return_url: `${window.location.origin}/my-orders?payment_provider=dodo`,
          cancel_url: cancelUrl,
        }),
      });
      const result = (await response.json().catch(() => ({}))) as DodoCheckoutResponse;

      if (response.status === 401) {
        setShowSignModal(true);
        return;
      }

      let checkout = result.data;
      if (!response.ok || result.code !== 0 || !checkout?.checkout_url) {
        checkout = await recoverCheckoutAttempt({
          checkoutAttemptId,
          provider: "dodo",
          productId,
        });
      }

      if (!checkout?.checkout_url) {
        throw new Error(result.message || "Dodo checkout could not be started");
      }

      trackAnalyticsEvent("CheckoutCreated", checkoutAnalytics);
      rememberPendingPurchase({
        ...checkoutAnalytics,
        amount_minor: amountMinor,
        currency,
      });
      trackAnalyticsEvent("CheckoutRedirected", checkoutAnalytics);
      redirectToCheckout(checkout.checkout_url, checkout.session_id);
    } catch (error) {
      console.error("[Dodo][Checkout] client failed", {
        message: error instanceof Error ? error.message : "unknown error",
        checkoutAttemptId: attemptIdRef.current,
        productId,
      });
      toast.error(
        error instanceof Error
          ? error.message
          : "Dodo checkout could not be started",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button
      type="button"
      variant="default"
      className="relative z-10 w-full border border-sky-400 bg-sky-600 py-5 text-base font-semibold text-white shadow-md shadow-sky-950/30 transition-colors hover:bg-sky-500 hover:text-white focus-visible:ring-2 focus-visible:ring-sky-300 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:bg-sky-700 disabled:text-white disabled:opacity-70"
      disabled={loading}
      onClick={startCheckout}
    >
      {loading ? (
        <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
      ) : (
        <CreditCard className="mr-2 size-4" aria-hidden="true" />
      )}
      <span>{loading ? "Opening Dodo…" : "Pay with Dodo"}</span>
    </Button>
  );
}
