"use client";

import { CreditCard, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useAppContext } from "@/contexts/app";
import { collectDeviceInfo } from "@/lib/device-info";
import {
  buildCheckoutExitReturnUrl,
  createProviderCheckoutAttemptId,
} from "@/lib/payment/checkout-exit-return";
import { PAYMENT_ENTRY_VISIBILITY } from "@/lib/payment/checkout-visibility";

export function ClinkPricingCheckout({ productId }: { productId: string }) {
  const { user, setShowSignModal } = useAppContext();
  const [loading, setLoading] = useState(false);

  if (
    !PAYMENT_ENTRY_VISIBILITY.clink ||
    process.env.NEXT_PUBLIC_CLINK_CHECKOUT_ENABLED !== "true"
  ) return null;

  async function startCheckout() {
    if (!user) {
      setShowSignModal(true);
      return;
    }
    if (loading) return;

    setLoading(true);
    try {
      const checkoutAttemptId = createProviderCheckoutAttemptId("clink");
      const cancelUrl = buildCheckoutExitReturnUrl({
        currentUrl: window.location.href,
        checkoutAttemptId,
        productId,
        provider: "clink",
      });

      const response = await fetch("/api/clink/checkout/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: productId,
          checkout_attempt_id: checkoutAttemptId,
          cancel_url: cancelUrl,
          ...collectDeviceInfo(),
        }),
      });
      const result = (await response.json().catch(() => ({}))) as {
        code?: number;
        message?: string;
        data?: { checkout_url?: string };
      };

      if (response.status === 401) {
        setShowSignModal(true);
        return;
      }
      if (!response.ok || result.code !== 0 || !result.data?.checkout_url) {
        throw new Error(result.message || "Clink checkout failed");
      }
      window.location.assign(result.data.checkout_url);
    } catch (error) {
      console.error("[Clink][Checkout] client failed", {
        message: error instanceof Error ? error.message : "unknown error",
      });
      toast.error(
        error instanceof Error
          ? error.message
          : "Clink checkout could not be started",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <Button
      type="button"
      variant="default"
      className="relative z-10 w-full border border-violet-500 bg-violet-700 py-5 text-base font-semibold text-white shadow-md shadow-violet-950/30 transition-colors hover:bg-violet-600 hover:text-white focus-visible:ring-2 focus-visible:ring-violet-400 focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:bg-violet-800 disabled:text-white disabled:opacity-70"
      disabled={loading}
      onClick={startCheckout}
    >
      {loading ? (
        <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
      ) : (
        <CreditCard className="mr-2 size-4" aria-hidden="true" />
      )}
      <span>{loading ? "Opening Clink…" : "Pay with Clink"}</span>
    </Button>
  );
}
