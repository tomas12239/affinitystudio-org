"use client";

import { CreditCard, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useAppContext } from "@/contexts/app";
import {
  getPricingSurface,
  rememberAuthSource,
  rememberPendingPurchase,
  trackAnalyticsEvent,
  type PricingSurface,
} from "@/lib/analytics";
import { getPaymentAvailability } from "@/lib/payment/checkout-availability-client";
import { recoverCheckoutAttempt } from "@/lib/payment/checkout-recovery-client";
import { PAYMENT_ENTRY_VISIBILITY } from "@/lib/payment/checkout-visibility";

type CheckoutResponse = {
  code?: number;
  message?: string;
  data?: { order_no?: string; session_id?: string; checkout_url?: string };
};

function newAttemptId() {
  return `anyway_${crypto.randomUUID()}`;
}

export function AnywayPricingCheckout({
  productId,
  amountMinor,
  currency,
  featured = false,
  buttonLabel,
  pricingGroup,
  pricingSurface,
  source,
}: {
  productId: string;
  amountMinor: number;
  currency: string;
  featured?: boolean;
  buttonLabel?: string;
  pricingGroup?: string;
  pricingSurface?: PricingSurface;
  source?: string;
}) {
  const { user, setShowSignModal } = useAppContext();
  const locale = useLocale();
  const t = useTranslations("pricing");
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const attemptRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    let active = true;
    void getPaymentAvailability().then((value) => {
      if (active) setEnabled(value.anyway);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!PAYMENT_ENTRY_VISIBILITY.anyway) return null;

  async function startCheckout() {
    const resolvedSurface = pricingSurface || getPricingSurface();
    const resolvedSource = source || resolvedSurface;
    const normalizedCurrency = currency.toUpperCase();
    const amountMajor = amountMinor / 100;

    trackAnalyticsEvent("PaymentButtonClicked", {
      source: resolvedSource,
      pricing_surface: resolvedSurface,
      pricing_group: pricingGroup,
      product_id: productId,
      payment_method: "anyway",
    });

    if (!user) {
      rememberAuthSource(`checkout_${productId}`);
      setShowSignModal(true);
      return;
    }
    if (enabled === false) {
      toast.info(
        t("checkout_activating", {
          defaultMessage:
            "Card checkout is being activated for AffinityStudio. Your free starter AI credits are ready to use right now.",
        }),
      );
      return;
    }
    if (loading) return;
    setLoading(true);

    trackAnalyticsEvent(
      "BeginCheckout",
      {
        source: resolvedSource,
        pricing_surface: resolvedSurface,
        pricing_group: pricingGroup,
        product_id: productId,
        payment_method: "anyway",
      },
      { currency: normalizedCurrency, amount: amountMajor },
    );

    const checkoutAttemptId = attemptRef.current || newAttemptId();
    attemptRef.current = checkoutAttemptId;
    try {
      const response = await fetch("/api/anyway/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: productId,
          checkout_attempt_id: checkoutAttemptId,
          locale,
        }),
      });
      const payload = (await response.json()) as CheckoutResponse;
      if (!response.ok || payload.code !== 0 || !payload.data?.checkout_url) {
        const recovered = await recoverCheckoutAttempt({
          provider: "anyway",
          productId,
          checkoutAttemptId,
        });
        if (recovered?.checkout_url) {
          rememberPendingPurchase({
            source: resolvedSource,
            pricing_surface: resolvedSurface,
            pricing_group: pricingGroup,
            product_id: productId,
            payment_method: "anyway",
            amount_minor: amountMinor,
            currency: normalizedCurrency,
          });
          trackAnalyticsEvent("CheckoutRedirected", {
            source: resolvedSource,
            pricing_surface: resolvedSurface,
            product_id: productId,
            payment_method: "anyway",
            recovered: true,
          });
          window.location.assign(recovered.checkout_url);
          return;
        }
        throw new Error(payload.message || "Unable to start checkout");
      }

      rememberPendingPurchase({
        source: resolvedSource,
        pricing_surface: resolvedSurface,
        pricing_group: pricingGroup,
        product_id: productId,
        payment_method: "anyway",
        amount_minor: amountMinor,
        currency: normalizedCurrency,
      });
      trackAnalyticsEvent("CheckoutRedirected", {
        source: resolvedSource,
        pricing_surface: resolvedSurface,
        product_id: productId,
        payment_method: "anyway",
      });
      window.location.assign(payload.data.checkout_url);
    } catch (error) {
      attemptRef.current = undefined;
      toast.error(
        error instanceof Error ? error.message : "Unable to start checkout",
      );
      setLoading(false);
    }
  }

  const amount = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(amountMinor / 100);

  const toneClass = featured
    ? "border-0 bg-[#a7f175] text-[#0c100b] shadow-[0_12px_28px_rgba(167,241,117,0.22)] hover:bg-[#baf690]"
    : "border border-white/15 bg-white/[0.08] text-[#f5f2eb] hover:border-[#a7f175]/50 hover:bg-white/[0.14]";

  return (
    <Button
      className={`min-h-[50px] w-full rounded-xl px-4 text-sm font-bold transition duration-200 ${toneClass}`}
      disabled={loading}
      onClick={startCheckout}
      type="button"
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <CreditCard className="h-4 w-4" />
      )}
      <span>
        {loading
          ? t("opening_checkout", { defaultMessage: "Opening checkout…" })
          : buttonLabel ||
            t("continue_to_checkout", {
              defaultMessage: "Continue to Checkout",
            })}
      </span>
      {!loading && <span translate="no">· {amount}</span>}
    </Button>
  );
}
