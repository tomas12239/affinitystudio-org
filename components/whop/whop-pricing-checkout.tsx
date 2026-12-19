"use client";

import { useEffect, useRef, useState } from "react";
import { CreditCard, Loader2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  createCheckoutAnalyticsContext,
  rememberPendingPurchase,
  trackAnalyticsEvent,
  type CheckoutAnalyticsContext,
} from "@/lib/analytics";
import { sanitizeCheckoutAnalyticsContext } from "@/lib/checkout-analytics";
import { getPaymentAvailability } from "@/lib/payment/checkout-availability-client";
import {
  buildCheckoutExitReturnUrl,
  createProviderCheckoutAttemptId,
  rememberCheckoutExitCandidate,
} from "@/lib/payment/checkout-exit-return";
import { PAYMENT_ENTRY_VISIBILITY } from "@/lib/payment/checkout-visibility";
import {
  getPaymentRequestId,
  reportPaymentError,
} from "@/lib/payment/payment-error-client";

type WhopCheckoutResponse = {
  code?: number;
  message?: string;
  data?: {
    order_no?: string;
    session_id?: string;
    checkout_url?: string;
  };
};

const REDIRECT_LOCK_FALLBACK_MS = 5_000;

export function WhopPricingCheckout({
  productId,
  amountMinor,
  currency = "usd",
  featured = false,
  secondary = false,
  analyticsContext,
  buttonLabel,
}: {
  productId: string;
  amountMinor: number;
  currency?: string;
  featured?: boolean;
  secondary?: boolean;
  analyticsContext?: CheckoutAnalyticsContext;
  buttonLabel?: string;
}) {
  const locale = useLocale();
  const tPricing = useTranslations("pricing");
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const inFlightRef = useRef(false);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const releaseLock = () => {
    inFlightRef.current = false;
    setLoading(false);
    if (resetTimerRef.current !== null) {
      clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  };

  useEffect(() => {
    let active = true;
    getPaymentAvailability().then((availability) => {
      if (active) setEnabled(availability.whop);
    });

    const handlePageShow = () => releaseLock();
    window.addEventListener("pageshow", handlePageShow);
    return () => {
      active = false;
      window.removeEventListener("pageshow", handlePageShow);
      if (resetTimerRef.current !== null) {
        clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
    };
  }, []);

  if (!PAYMENT_ENTRY_VISIBILITY.whop) return null;

  const openCheckout = async () => {
    if (enabled === false) {
      toast.info(
        <span>
          Card checkout is being updated for AffinityStudio. Your free starter AI
          credits are ready to use right now.
        </span>,
      );
      return;
    }
    if (inFlightRef.current || loading) return;
    inFlightRef.current = true;
    setLoading(true);
    let redirecting = false;

    const checkoutAttemptId = createProviderCheckoutAttemptId("whop");
    const mergedAnalytics = createCheckoutAnalyticsContext({
      ...analyticsContext,
      product_id: productId,
      payment_method: "whop",
    });
    trackAnalyticsEvent("PaymentButtonClicked", mergedAnalytics);

    let httpStatus: number | undefined;
    let requestId: string | undefined;
    try {
      const cancelUrl = buildCheckoutExitReturnUrl({
        currentUrl: window.location.href,
        checkoutAttemptId,
        productId,
        provider: "whop",
      });
      const response = await fetch("/api/whop/checkout/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: productId,
          checkout_attempt_id: checkoutAttemptId,
          locale,
          cancel_url: cancelUrl,
          analytics_context: sanitizeCheckoutAnalyticsContext(mergedAnalytics),
        }),
      });
      httpStatus = response.status;
      requestId = getPaymentRequestId(response);
      const payload = (await response.json().catch(() => ({}))) as WhopCheckoutResponse;

      if (!response.ok || payload.code !== 0 || !payload.data?.checkout_url) {
        throw new Error(payload.message || "Unable to start secure checkout");
      }

      trackAnalyticsEvent("CheckoutCreated", mergedAnalytics);
      rememberPendingPurchase({
        ...mergedAnalytics,
        amount_minor: amountMinor,
        currency,
      });
      rememberCheckoutExitCandidate({
        checkoutAttemptId,
        productId,
        provider: "whop",
      });
      trackAnalyticsEvent("CheckoutRedirected", mergedAnalytics);

      redirecting = true;
      resetTimerRef.current = setTimeout(() => {
        releaseLock();
      }, REDIRECT_LOCK_FALLBACK_MS);
      window.location.assign(payload.data.checkout_url);
    } catch (error) {
      trackAnalyticsEvent("CheckoutFailed", {
        ...mergedAnalytics,
        http_status: httpStatus,
      });
      void reportPaymentError({
        checkoutAttemptId,
        provider: "whop",
        entryPoint: "whop_button",
        stage: "whop_checkout_failed",
        error,
        httpStatus,
        requestId,
        apiPath: "/api/whop/checkout",
        productId,
      });
      toast.error(
        <span>
          {error instanceof Error
            ? error.message
            : "Unable to open secure checkout. Please try again."}
        </span>,
      );
    } finally {
      if (!redirecting) releaseLock();
    }
  };

  const amount = new Intl.NumberFormat(locale === "en" ? "en-US" : locale, {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amountMinor / 100);

  const toneClass = secondary
    ? "border border-white/15 bg-white/[0.06] text-white shadow-xs hover:border-[#a7f175]/50 hover:bg-white/[0.1]"
    : featured
      ? "border-0 bg-[#a7f175] text-[#0c100b] shadow-sm hover:bg-[#95e262]"
      : "border border-white/15 bg-white/10 text-white shadow-xs hover:border-[#a7f175]/60 hover:bg-[#a7f175] hover:text-[#0c100b]";

  return (
    <Button
      className={`min-h-[50px] w-full rounded-xl px-4 text-sm font-bold transition duration-200 ${toneClass}`}
      disabled={loading}
      data-whop-checkout={productId}
      onClick={openCheckout}
      type="button"
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <CreditCard className="h-4 w-4 shrink-0" />
      )}
      <span>
        {loading
          ? tPricing.has("opening_checkout")
            ? tPricing("opening_checkout")
            : "Opening checkout…"
          : secondary
            ? "Pay with Whop"
            : buttonLabel ||
              (tPricing.has("continue_to_checkout")
                ? tPricing("continue_to_checkout")
                : "Continue to Checkout")}
      </span>
      {!loading && !secondary && <span translate="no">· {amount}</span>}
    </Button>
  );
}
