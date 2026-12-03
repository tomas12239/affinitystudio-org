"use client";

import { redirectToCheckout } from "@/lib/payment/checkout-return";
import { buildCheckoutExitReturnUrl } from "@/lib/payment/checkout-exit-return";

import {
  PAYMENT_ENTRY_VISIBILITY,
  PAYPAL_ENTRY_VISIBLE,
} from "@/lib/payment/checkout-visibility";

import { productData } from "@/components/blocks/pricing-i18n";
import MobilePayPalCheckout from "@/components/pricing/mobile-paypal-checkout";
import { AnywayPricingCheckout } from "@/components/anyway/anyway-pricing-checkout";
import { WaffoPricingCheckout } from "@/components/waffo/waffo-pricing-checkout";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAppContext } from "@/contexts/app";
import { recoverCheckoutAttempt } from "@/lib/payment/checkout-recovery-client";
import { getPricingOutputEstimates } from "@/lib/payment/catalog";
import {
  Check,
  ChevronDown,
  CreditCard,
  Gem,
  Loader2,
  ShieldCheck,
  Sparkles,
  WalletCards,
} from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import {
  type ComponentType,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";

const STRIPE_CHECKOUT_ENABLED = PAYMENT_ENTRY_VISIBILITY.stripe;

type PurchaseType = "subscription" | "one-time";
type SubscriptionPeriod = "monthly" | "yearly";
type PricingGroup = SubscriptionPeriod | "one-time";

type PricingProduct = {
  product_id: string;
  product_name: string;
  amount: number;
  currency: string;
  credits: number;
  valid_months: number | null;
  interval: string;
  is_free?: boolean;
  is_featured?: boolean;
  enabled?: boolean;
  available?: boolean;
  eligible?: boolean;
};

type LocalizedPlan = {
  group?: string;
  title?: string;
  description?: string;
  features_title?: string;
  features?: string[];
};

type MobilePayPalProps = {
  productId: string;
  mode: "order" | "subscription";
  locale: string;
  isAuthenticated: boolean;
  onRequireLogin: () => void;
  walletLabel: string;
  variant?: "full" | "wallet-only";
  amountMinor?: number;
  currency?: string;
  pricingGroup?: string;
  productName?: string;
  credits?: number;
  interval?: string;
  validMonths?: number | null;
};

const PayPalCheckout =
  MobilePayPalCheckout as ComponentType<MobilePayPalProps>;
const CATALOG = productData as unknown as Record<
  PricingGroup,
  readonly PricingProduct[]
>;
const DEFAULT_PURCHASE_TYPE: PurchaseType = "subscription";
const DEFAULT_SUBSCRIPTION_PERIOD: SubscriptionPeriod = "yearly";

function eligibleProducts(group: PricingGroup) {
  return (CATALOG[group] || []).filter(
    (product) =>
      product.amount > 0 &&
      !product.is_free &&
      product.enabled !== false &&
      product.available !== false &&
      product.eligible !== false,
  );
}

function defaultPlanIndex(products: readonly PricingProduct[]) {
  const featuredIndex = products.findIndex((product) => product.is_featured);
  return featuredIndex >= 0 ? featuredIndex : 0;
}

function formatAmount(product: PricingProduct, locale: string, amount = product.amount) {
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency: product.currency.toUpperCase(),
    minimumFractionDigits: 2,
  }).format(amount / 100);
}

function createAttemptId() {
  return (
    globalThis.crypto?.randomUUID?.() ||
    `mobile_${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`
  );
}

async function startStripeCheckout(
  product: PricingProduct,
  locale: string,
  analyticsContext?: Record<string, unknown>,
) {
  const checkoutAttemptId = createAttemptId();
  const cancelUrl = buildCheckoutExitReturnUrl({
    currentUrl: window.location.href,
    checkoutAttemptId,
    productId: product.product_id,
    provider: "stripe",
  });

  let response: Response;
  try {
    response = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...product,
        locale,
        cancel_url: cancelUrl,
        checkout_attempt_id: checkoutAttemptId,
        analytics_context: analyticsContext,
      }),
    });
  } catch (error) {
    const recovered = await recoverCheckoutAttempt({
      checkoutAttemptId,
      provider: "stripe",
      productId: product.product_id,
    });
    if (!recovered?.checkout_url) throw error;
    return recovered;
  }

  let payload: {
    code?: number;
    message?: string;
    data?: { checkout_url?: string; session_id?: string };
  };
  try {
    payload = await response.json();
  } catch (error) {
    const recovered = await recoverCheckoutAttempt({
      checkoutAttemptId,
      provider: "stripe",
      productId: product.product_id,
    });
    if (!recovered?.checkout_url) throw error;
    return recovered;
  }

  if (!response.ok || payload.code !== 0 || !payload.data?.checkout_url) {
    throw new Error(payload.message || "Checkout failed");
  }
  return payload.data;
}

export default function MobileStarterPricingModal() {
  const appContext = useAppContext();
  const {
    showPricingModal,
    setShowPricingModal,
    user,
  } = appContext;
  const loginContext = appContext as typeof appContext & {
    openSignModal?: () => void;
    setShowSignModal?: (open: boolean) => void;
    pricingModalContext?: Record<string, unknown>;
  };
  const locale = useLocale();
  const t = useTranslations("mobile_starter_pricing_modal");
  const pricing = useTranslations("pricing");
  const [purchaseType, setPurchaseType] = useState<PurchaseType>(
    DEFAULT_PURCHASE_TYPE,
  );
  const [subscriptionPeriod, setSubscriptionPeriod] =
    useState<SubscriptionPeriod>(DEFAULT_SUBSCRIPTION_PERIOD);
  const [selectedPlanIndex, setSelectedPlanIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [showPayPal, setShowPayPal] = useState(false);
  const stripeRedirectPendingRef = useRef(false);

  const activeGroup: PricingGroup =
    purchaseType === "one-time" ? "one-time" : subscriptionPeriod;
  const products = useMemo(() => eligibleProducts(activeGroup), [activeGroup]);
  const safeSelectedPlanIndex = Math.min(
    selectedPlanIndex,
    Math.max(products.length - 1, 0),
  );
  const selectedProduct = products[safeSelectedPlanIndex];

  const localizedPlans = useMemo(() => {
    const rawPlans = pricing.raw("plans");
    return Array.isArray(rawPlans)
      ? (rawPlans as LocalizedPlan[]).filter(
          (plan) => plan.group === activeGroup,
        )
      : [];
  }, [activeGroup, pricing]);

  const selectedLocalizedPlan = useMemo(() => {
    if (!selectedProduct) return undefined;
    const sourceIndex = (CATALOG[activeGroup] || []).findIndex(
      (product) => product.product_id === selectedProduct.product_id,
    );
    return localizedPlans[sourceIndex] || localizedPlans[safeSelectedPlanIndex];
  }, [
    activeGroup,
    localizedPlans,
    safeSelectedPlanIndex,
    selectedProduct,
  ]);

  const displayedAmount =
    selectedProduct && activeGroup === "yearly"
      ? selectedProduct.amount / 12
      : selectedProduct?.amount || 0;
  const actualCharge = selectedProduct
    ? formatAmount(selectedProduct, locale)
    : "";
  const displayedPrice = selectedProduct
    ? formatAmount(selectedProduct, locale, displayedAmount)
    : "";
  const outputEstimates = selectedProduct
    ? getPricingOutputEstimates(selectedProduct.credits)
    : { images: 0 };

  const requireLogin = useCallback(() => {
    if (loginContext.openSignModal) {
      loginContext.openSignModal();
      return;
    }
    loginContext.setShowSignModal?.(true);
  }, [loginContext]);

  const resetCheckoutState = useCallback(() => {
    stripeRedirectPendingRef.current = false;
    setIsLoading(false);
  }, []);

  useEffect(() => {
    const handlePageShow = () => resetCheckoutState();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") resetCheckoutState();
    };
    window.addEventListener("pageshow", handlePageShow);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("pageshow", handlePageShow);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [resetCheckoutState]);

  const handleOpenChange = useCallback(
    (open: boolean) => {
      setShowPricingModal(open);
      if (!open) {
        setPurchaseType(DEFAULT_PURCHASE_TYPE);
        setSubscriptionPeriod(DEFAULT_SUBSCRIPTION_PERIOD);
        setSelectedPlanIndex(0);
        setShowPayPal(false);
        resetCheckoutState();
      }
    },
    [resetCheckoutState, setShowPricingModal],
  );

  const selectPurchaseType = (type: PurchaseType) => {
    const group =
      type === "one-time" ? "one-time" : DEFAULT_SUBSCRIPTION_PERIOD;
    setPurchaseType(type);
    setSelectedPlanIndex(defaultPlanIndex(eligibleProducts(group)));
    setShowPayPal(false);
  };

  const selectSubscriptionPeriod = (period: SubscriptionPeriod) => {
    setSubscriptionPeriod(period);
    setSelectedPlanIndex(defaultPlanIndex(eligibleProducts(period)));
    setShowPayPal(false);
  };

  const handleStripeCheckout = async () => {
    if (!user) return requireLogin();
    if (!selectedProduct || isLoading) return;
    let redirectStarted = false;
    setIsLoading(true);
    try {
      const checkout = await startStripeCheckout(
        selectedProduct,
        locale,
        loginContext.pricingModalContext,
      );
      stripeRedirectPendingRef.current = true;
      redirectStarted = true;
      redirectToCheckout(checkout.checkout_url!, checkout.session_id);
    } catch (error) {
      redirectStarted = false;
      console.error("[Mobile Pricing] Stripe checkout failed", error);
      toast.error(<span>{t("checkout_failed")}</span>);
    } finally {
      if (!redirectStarted) {
        stripeRedirectPendingRef.current = false;
        setIsLoading(false);
      }
    }
  };

  if (!selectedProduct) return null;

  const selectedTitle =
    selectedLocalizedPlan?.title || selectedProduct.product_name;
  const features = Array.isArray(selectedLocalizedPlan?.features)
    ? selectedLocalizedPlan.features
    : [];
  const paypalMode =
    activeGroup === "one-time" ? "order" : "subscription";

  return (
    <Dialog open={showPricingModal} onOpenChange={handleOpenChange}>
      <DialogContent
        dir={locale.startsWith("ar") ? "rtl" : "ltr"}
        className="bottom-0 top-auto h-[96svh] max-h-[96svh] w-full max-w-[680px] translate-y-0 gap-0 overflow-hidden rounded-b-none rounded-t-[30px] border border-b-0 border-white/15 bg-[#101014] p-0 font-mono text-white shadow-[0_30px_100px_rgba(0,0,0,0.78)] focus:outline-none data-[state=open]:slide-in-from-bottom-6 data-[state=open]:zoom-in-100 [@media(max-height:720px)]:h-[100svh] [@media(max-height:720px)]:max-h-[100svh] [@media(max-height:720px)]:rounded-t-none [&>button]:right-4 [&>button]:top-5 [&>button]:z-30 [&>button]:h-11 [&>button]:w-11 [&>button]:rounded-full [&>button]:bg-white/[0.08] [&>button]:text-white [&>button]:opacity-100"
      >
        <div className="relative z-10 flex h-full min-h-0 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-5 pt-7 min-[390px]:px-5">
            <DialogHeader className="space-y-1.5 pr-11 text-start">
              <div className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.16em] text-fuchsia-300 [@media(max-height:720px)]:hidden">
                <Sparkles aria-hidden="true" className="h-4 w-4" />
                <span>{t("choose_title")}</span>
              </div>
              <DialogTitle className="text-[22px] font-black leading-tight tracking-tight text-white">
                <span>{t("payment_title")}</span>
              </DialogTitle>
              <DialogDescription className="sr-only">
                <span>{t("choose_description")}</span>
              </DialogDescription>
            </DialogHeader>

            <section className="mt-4 [@media(max-height:720px)]:mt-2" aria-label={t("purchase_type")}>
              <span className="mb-2 block text-[10px] font-black uppercase tracking-[0.16em] text-zinc-500">
                {t("purchase_type")}
              </span>
              <div className="grid grid-cols-2 rounded-xl border border-white/10 bg-black/30 p-1">
                <button
                  aria-pressed={purchaseType === "subscription"}
                  className={`min-h-10 rounded-lg px-2 text-xs font-black ${purchaseType === "subscription" ? "bg-white text-black" : "text-zinc-400"}`}
                  onClick={() => selectPurchaseType("subscription")}
                  type="button"
                >
                  <span>{t("subscription_option")}</span>
                </button>
                <button
                  aria-pressed={purchaseType === "one-time"}
                  className={`min-h-10 rounded-lg px-2 text-xs font-black ${purchaseType === "one-time" ? "bg-white text-black" : "text-zinc-400"}`}
                  onClick={() => selectPurchaseType("one-time")}
                  type="button"
                >
                  <span>{t("one_time_option")}</span>
                </button>
              </div>
            </section>

            {purchaseType === "subscription" && (
              <section className="mt-3" aria-label={t("billing_period")}>
                <div className="grid grid-cols-2 rounded-xl border border-white/10 bg-white/[0.035] p-1">
                  {(["monthly", "yearly"] as const).map((period) => (
                    <button
                      aria-pressed={subscriptionPeriod === period}
                      className={`min-h-9 rounded-lg px-2 text-xs font-bold ${subscriptionPeriod === period ? "bg-white/[0.11] text-white" : "text-zinc-500"}`}
                      key={period}
                      onClick={() => selectSubscriptionPeriod(period)}
                      type="button"
                    >
                      <span>{t(period === "monthly" ? "billing_monthly" : "billing_yearly")}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            <section className="mt-4 [@media(max-height:720px)]:mt-2" aria-label={t("plan_selector_label")}>
              <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {products.map((product, index) => {
                  const sourceIndex = (CATALOG[activeGroup] || []).findIndex(
                    (item) => item.product_id === product.product_id,
                  );
                  const localizedPlan =
                    localizedPlans[sourceIndex] || localizedPlans[index];
                  const isSelected = index === safeSelectedPlanIndex;
                  const chipAmount =
                    activeGroup === "yearly" ? product.amount / 12 : product.amount;
                  return (
                    <button
                      aria-pressed={isSelected}
                      className={`min-h-[66px] min-w-[116px] flex-1 snap-start rounded-xl border px-3 py-2.5 text-start [@media(max-height:720px)]:min-h-[54px] [@media(max-height:720px)]:py-2 ${isSelected ? "border-fuchsia-300/70 bg-fuchsia-400/[0.12]" : "border-white/10 bg-white/[0.025]"}`}
                      key={product.product_id}
                      onClick={() => {
                        setSelectedPlanIndex(index);
                        setShowPayPal(false);
                      }}
                      type="button"
                    >
                      <span className="block truncate text-xs font-black text-white">
                        {localizedPlan?.title || product.product_name}
                      </span>
                      <span className="mt-1 block text-[13px] font-black text-zinc-300" translate="no">
                        {formatAmount(product, locale, chipAmount)}
                        {activeGroup !== "one-time" ? t("per_month") : ""}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="mt-3 rounded-[20px] border border-white/12 bg-white/[0.055] p-4 [@media(max-height:720px)]:mt-2 [@media(max-height:720px)]:p-3">
              <span className="block text-[10px] font-black uppercase tracking-[0.16em] text-zinc-500">
                {t("selected_plan")}
              </span>
              <span className="mt-1 block truncate text-base font-black text-white">
                {selectedTitle}
              </span>
              <div className="mt-3 flex flex-wrap items-end gap-x-2 [@media(max-height:720px)]:mt-2">
                <span className="text-[34px] font-black leading-none tracking-[-0.04em] text-white" translate="no">
                  {displayedPrice}
                </span>
                <span className="text-sm font-bold text-zinc-400">
                  {activeGroup === "one-time" ? t("once") : t("per_month")}
                </span>
              </div>
              <span className="mt-1.5 block text-xs font-bold text-zinc-400">
                {t(
                  activeGroup === "monthly"
                    ? "charged_monthly"
                    : activeGroup === "yearly"
                      ? "charged_yearly"
                      : "charged_once",
                  { amount: actualCharge },
                )}
              </span>
            </section>

            <div className="mt-3 flex items-center gap-3 rounded-2xl border border-fuchsia-300/15 bg-fuchsia-400/[0.08] px-3 py-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.08] text-fuchsia-200">
                <Gem className="h-5 w-5" />
              </span>
              <div>
                <span className="block text-[10px] font-bold uppercase tracking-wide text-zinc-500 [@media(max-height:720px)]:hidden">
                  {t("credits_label")}
                </span>
                <span className="text-sm font-black text-white" translate="no">
                  {selectedProduct.credits.toLocaleString(locale)}
                </span>
                <span className="ms-1 text-xs font-bold text-zinc-400">
                  {t("credits", { credits: "" }).trim()}
                </span>
                <span className="mt-1 block text-[11px] font-semibold leading-4 text-zinc-500">
                  {pricing("comparison.image_generations", {
                    count: outputEstimates.images.toLocaleString(locale),
                  })}
                </span>
              </div>
            </div>

            {PAYPAL_ENTRY_VISIBLE && (
            <section className="mt-4">
              <span className="mb-2 block text-[10px] font-black uppercase tracking-[0.16em] text-zinc-500">
                {t("other_payment_methods")}
              </span>
              <button
                aria-expanded={showPayPal}
                className="flex min-h-[52px] w-full items-center justify-between rounded-xl border border-white/12 bg-white/[0.045] px-3 text-start"
                onClick={() => setShowPayPal((open) => !open)}
                type="button"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <WalletCards className="h-5 w-5 shrink-0 text-[#4da7ff]" />
                  <span className="truncate text-sm font-black text-white">
                    <span translate="no">PayPal</span>
                    <span className="font-bold text-zinc-500">
                      {" "} / <span translate="no">PayPal Credit</span>
                    </span>
                  </span>
                </span>
                <ChevronDown className={`h-4 w-4 shrink-0 text-zinc-500 ${showPayPal ? "rotate-180" : ""}`} />
              </button>
              {showPayPal && (
                <div className="mt-3 rounded-xl border border-white/10 bg-white p-3 text-zinc-950">
                  <PayPalCheckout
                    amountMinor={selectedProduct.amount}
                    credits={selectedProduct.credits}
                    currency={selectedProduct.currency}
                    interval={selectedProduct.interval}
                    isAuthenticated={Boolean(user)}
                    locale={locale}
                    mode={paypalMode}
                    onRequireLogin={requireLogin}
                    pricingGroup={activeGroup}
                    productId={selectedProduct.product_id}
                    productName={selectedProduct.product_name}
                    validMonths={selectedProduct.valid_months}
                    variant="full"
                    walletLabel={t("pay_paypal")}
                  />
                </div>
              )}
            </section>
            )}

            <section className="mt-4 rounded-[18px] border border-white/10 bg-white/[0.025] p-4">
              <span className="flex items-center gap-2 text-sm font-black text-white">
                <Check className="h-4 w-4 text-emerald-400" />
                <span>{selectedLocalizedPlan?.features_title || t("included_title")}</span>
              </span>
              {selectedLocalizedPlan?.description && (
                <p className="mt-2 text-xs leading-5 text-zinc-500">
                  <span>{selectedLocalizedPlan.description}</span>
                </p>
              )}
              {features.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {features.map((feature) => (
                    <li className="flex items-start gap-2 text-xs leading-5 text-zinc-400" key={feature}>
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>
              )}
              <Link
                className="mt-3 inline-flex min-h-10 items-center text-xs font-black text-fuchsia-300 underline-offset-4 hover:underline"
                href={locale === "en" ? "/pricing" : `/${locale}/pricing`}
                onClick={() => handleOpenChange(false)}
              >
                <span>{t("view_more_plans")}</span>
              </Link>
            </section>
          </div>

          <footer className="shrink-0 border-t border-white/10 bg-[#101014]/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-16px_40px_rgba(0,0,0,0.46)] backdrop-blur-xl min-[390px]:px-5">
            {STRIPE_CHECKOUT_ENABLED && (
              <Button
                className="min-h-[54px] w-full whitespace-normal rounded-xl border border-white bg-white px-3 font-mono text-sm font-black text-black hover:bg-zinc-200 disabled:opacity-60"
                disabled={isLoading}
                onClick={handleStripeCheckout}
                type="button"
              >
                <span aria-hidden="true">
                  {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
                </span>
                <span>{isLoading ? t("processing") : t("pay_by_card")}</span>
                {!isLoading && <span translate="no">· {actualCharge}</span>}
              </Button>
            )}
            <AnywayPricingCheckout
              productId={selectedProduct.product_id}
              amountMinor={selectedProduct.amount}
              currency={selectedProduct.currency}
            />
            <WaffoPricingCheckout
              productId={selectedProduct.product_id}
              isAuthenticated={Boolean(user)}
              onRequireLogin={requireLogin}
              featured={Boolean(selectedProduct.is_featured)}
            />
              <div className="mt-1.5 flex items-center justify-center gap-1.5 text-center text-[10px] font-medium text-zinc-500">
                <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>{t(activeGroup === "one-time" ? "secure_one_time" : "secure_subscription")}</span>
              </div>
          </footer>
        </div>
      </DialogContent>
    </Dialog>
  );
}
