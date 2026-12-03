"use client";

import { CreditCard, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useAppContext } from "@/contexts/app";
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
}: {
  productId: string;
  amountMinor: number;
  currency: string;
  featured?: boolean;
  buttonLabel?: string;
}) {
  const { user, setShowSignModal } = useAppContext();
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
    if (!user) {
      setShowSignModal(true);
      return;
    }
    if (enabled === false) {
      toast.info(
        "Card checkout is being activated for AffinityStudio. Your free starter AI credits are ready to use right now.",
      );
      return;
    }
    if (loading) return;
    setLoading(true);
    const checkoutAttemptId = attemptRef.current || newAttemptId();
    attemptRef.current = checkoutAttemptId;
    try {
      const response = await fetch("/api/anyway/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          product_id: productId,
          checkout_attempt_id: checkoutAttemptId,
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
          window.location.assign(recovered.checkout_url);
          return;
        }
        throw new Error(payload.message || "Unable to start checkout");
      }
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
    ? "bg-green-700 text-white shadow-sm hover:bg-green-800"
    : "bg-slate-900 text-white shadow-xs hover:bg-slate-800";

  return (
    <Button
      className={`min-h-[50px] w-full rounded-xl border-0 px-4 text-sm font-bold transition duration-200 ${toneClass}`}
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
          ? "Opening checkout…"
          : buttonLabel || "Continue to Checkout"}
      </span>
      {!loading && <span translate="no">· {amount}</span>}
    </Button>
  );
}
