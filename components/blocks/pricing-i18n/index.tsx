"use client";

import { redirectToCheckout } from "@/lib/payment/checkout-return";
import { buildCheckoutExitReturnUrl } from "@/lib/payment/checkout-exit-return";

import {
  PAYMENT_ENTRY_VISIBILITY,
  PAYPAL_ENTRY_VISIBLE,
} from "@/lib/payment/checkout-visibility";

import {
  Check,
  Crown,
  Eraser,
  ImageIcon,
  Infinity,
  Loader,
  ScanLine,
  Sparkles,
} from "lucide-react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useEffect, useState, useMemo, useRef } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import Icon from "@/components/icon";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { useAppContext } from "@/contexts/app";
import {
  createCheckoutAttemptId,
  getPaymentRequestId,
  reportPaymentError,
  wasPaymentErrorReported,
} from "@/lib/payment/payment-error-client";
import { recoverCheckoutAttempt } from "@/lib/payment/checkout-recovery-client";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { ClinkPricingCheckout } from "@/components/clink/clink-pricing-checkout";
import { DodoPricingCheckout } from "@/components/dodo/dodo-pricing-checkout";
import { AnywayPricingCheckout } from "@/components/anyway/anyway-pricing-checkout";
import { WaffoPricingCheckout } from "@/components/waffo/waffo-pricing-checkout";
import {
  PayPalPricingCheckout,
  PayPalPricingProvider,
} from "@/components/paypal/paypal-pricing-checkout";
import {
  getPaymentProduct,
  getPricingOutputEstimates,
  type PaymentProduct,
} from "@/lib/payment/catalog";
import {
  createCheckoutAnalyticsContext,
  rememberPendingPurchase,
  trackAnalyticsEvent,
} from "@/lib/analytics";

const STRIPE_CHECKOUT_ENABLED = PAYMENT_ENTRY_VISIBILITY.stripe;
// Keep the unlimited presentation available for restoration without changing entitlements.
const SHOW_ENTERPRISE_UNLIMITED = false;

type DisplayProduct = PaymentProduct & { is_featured?: boolean };

const pricingProduct = (
  productId: string,
  options: Pick<DisplayProduct, "is_featured"> = {},
): DisplayProduct => {
  const product = getPaymentProduct(productId);
  if (!product) {
    throw new Error(`Missing payment product: ${productId}`);
  }
  return { ...product, ...options };
};

// Keep the UI in lockstep with the server-side checkout and credit catalog.
export const productData = {
  monthly: [
    pricingProduct("starter_monthly"),
    pricingProduct("pro_monthly", { is_featured: true }),
    pricingProduct("business_monthly"),
  ],
  yearly: [
    pricingProduct("starter_yearly"),
    pricingProduct("pro_yearly", { is_featured: true }),
    pricingProduct("business_yearly"),
  ],
  "one-time": [
    pricingProduct("starter_pack"),
    pricingProduct("growth_pack", { is_featured: true }),
    pricingProduct("professional_pack"),
    pricingProduct("business_pack"),
  ]
};


export default function PricingI18n({
  headingLevel = "h2",
  sectionId = "pricing",
}: {
  headingLevel?: "h1" | "h2";
  sectionId?: string | null;
}) {
  const {
    user,
    setShowSignModal,
    showPricingModal,
    pricingModalContext,
  } = useAppContext();
  const t = useTranslations('pricing');
  const locale = useLocale();
  // 读取 URL 参数以决定是否展示来自额度不足的提示
  const searchParams = typeof window !== 'undefined' ? new URLSearchParams(window.location.search) : undefined;
  const fromPaywall = searchParams?.get('from') === 'insufficient_credits';
  
  // 仅弹出 toast，不在页面插入额外提示元素
  // 保持定价页干净：不再弹 toast

  const [group, setGroup] = useState("yearly");
  const [isLoading, setIsLoading] = useState(false);
  const [productId, setProductId] = useState<string | null>(null);

  useEffect(() => {
    const resetAfterReturn = () => {
      setIsLoading(false);
      setProductId(null);
    };
    window.addEventListener("pageshow", resetAfterReturn);
    return () => window.removeEventListener("pageshow", resetAfterReturn);
  }, []);
  const viewedPlansRef = useRef(new Set<string>());

  useEffect(() => {
    trackAnalyticsEvent("PricingSurfaceViewed", {
      ...(showPricingModal ? pricingModalContext : null),
      source:
        showPricingModal
          ? pricingModalContext?.source || "pricing_modal"
          : "pricing_page",
      pricing_surface: showPricingModal ? "modal" : "pricing_page",
      modal_variant: showPricingModal ? "default" : undefined,
    });
  }, [pricingModalContext, showPricingModal]);

  const rawGroups = t.raw('groups');
  const rawPlans = t.raw('plans');
  const groups = Array.isArray(rawGroups) ? rawGroups : [];
  const plans = Array.isArray(rawPlans) ? rawPlans : [];
  const Heading = headingLevel;

  // 接收外部事件强制切换到指定分组（用于顶部 CTA 跳转年付）
  useEffect(() => {
    const handler = (event: Event) => {
      const customEvent = event as CustomEvent<string>;
      const targetGroup = customEvent.detail;
      if (typeof targetGroup === "string") {
        setGroup(targetGroup);
      }
    };
    if (typeof window !== "undefined") {
      window.addEventListener("pricing:set-group", handler);
    }
    return () => {
      if (typeof window !== "undefined") {
        window.removeEventListener("pricing:set-group", handler);
      }
    };
  }, []);

  // Keep the localized plan copy and payment catalog in the same low-to-high order.
  const { currentPlans, indexMap } = useMemo(() => {
    const originalPlans = plans.filter((plan: any) => plan.group === group);
    const map: { [key: number]: number } = {};
    originalPlans.forEach((_: any, index: number) => {
      map[index] = index;
    });
    
    return {
      currentPlans: originalPlans,
      indexMap: map,
    };
  }, [plans, group]);

  useEffect(() => {
    currentPlans.forEach((_: any, index: number) => {
      const originalIndex = indexMap[index] ?? index;
      const currentProductData =
        group === "monthly"
          ? productData.monthly
          : group === "yearly"
            ? productData.yearly
            : productData["one-time"];
      const productInfo = currentProductData[originalIndex];
      if (!productInfo || productInfo.amount <= 0) return;

      const viewKey = `${showPricingModal ? "modal" : "pricing_page"}:${group}:${productInfo.product_id}`;
      if (viewedPlansRef.current.has(viewKey)) return;
      viewedPlansRef.current.add(viewKey);

      trackAnalyticsEvent("PricingPlanViewed", {
        ...(showPricingModal ? pricingModalContext : null),
        source: showPricingModal
          ? pricingModalContext?.source || "pricing_modal"
          : "pricing_page",
        pricing_surface: showPricingModal ? "modal" : "pricing_page",
        modal_variant: showPricingModal ? "default" : undefined,
        pricing_group: group,
        product_id: productInfo.product_id,
        interval: productInfo.interval,
        amount_minor: productInfo.amount,
        currency: productInfo.currency,
      });
    });
  }, [
    currentPlans,
    group,
    indexMap,
    pricingModalContext,
    showPricingModal,
  ]);

  const trackPlanSelected = (productInfo: any) => {
    if (!productInfo || productInfo.amount <= 0) return;
    trackAnalyticsEvent("PricingPlanSelected", {
      ...(showPricingModal ? pricingModalContext : null),
      source: showPricingModal
        ? pricingModalContext?.source || "pricing_modal"
        : "pricing_page",
      pricing_surface: showPricingModal ? "modal" : "pricing_page",
      modal_variant: showPricingModal ? "default" : undefined,
      pricing_group: group,
      product_id: productInfo.product_id,
      interval: productInfo.interval,
      amount_minor: productInfo.amount,
      currency: productInfo.currency,
    });
  };

  const handleCheckout = async (planIndex: number, cn_pay: boolean = false) => {
    let checkoutAttemptId: string | undefined;
    let checkoutProductId: string | undefined;
    try {
      if (!user) {
        setShowSignModal(true);
        return;
      }

      // planIndex 已经是原始索引（在渲染时已经通过 indexMap 转换过了），直接使用
      const originalIndex = planIndex;

      const currentPlans = group === "monthly" ? productData.monthly : 
                          group === "yearly" ? productData.yearly : 
                          productData["one-time"];
      const productInfo = currentPlans[originalIndex];
      
      if (!productInfo) return;
      const checkoutAnalytics = createCheckoutAnalyticsContext({
        ...(showPricingModal ? pricingModalContext : null),
        source:
          showPricingModal
            ? pricingModalContext?.source || "pricing_modal"
            : "pricing_page",
        pricing_surface: showPricingModal ? "modal" : "pricing_page",
        modal_variant: showPricingModal ? "default" : undefined,
        pricing_group: group,
        product_id: productInfo.product_id,
        payment_method: "stripe",
      });
      trackAnalyticsEvent("PaymentButtonClicked", checkoutAnalytics);

      checkoutAttemptId = createCheckoutAttemptId("stripe");
      checkoutProductId = productInfo.product_id;
      const cancelUrl = buildCheckoutExitReturnUrl({
        currentUrl: window.location.href,
        checkoutAttemptId,
        productId: productInfo.product_id,
        provider: "stripe",
      });

      const params = {
        cancel_url: cancelUrl,
        product_id: productInfo.product_id,
        product_name: productInfo.product_name,
        credits: productInfo.credits,
        interval: productInfo.interval,
        amount: productInfo.amount,
        currency: productInfo.currency,
        valid_months: productInfo.valid_months,
        checkout_attempt_id: checkoutAttemptId,
        analytics_context: checkoutAnalytics,
      };

      setIsLoading(true);
      setProductId(productInfo.product_id);

      let response: Response;
      try {
        response = await fetch("/api/checkout", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(params),
        });
      } catch (error) {
        const recovered = await recoverCheckoutAttempt({
          checkoutAttemptId,
          provider: "stripe",
          productId: checkoutProductId,
        });
        if (recovered?.checkout_url) {
          console.info("[Stripe][Checkout] create_response_recovered", {
            checkoutAttemptId,
            productId: checkoutProductId,
            orderNo: recovered.order_no,
          });
          response = Response.json({ code: 0, data: recovered });
        } else {
          reportPaymentError({
            checkoutAttemptId,
            provider: "stripe",
            entryPoint: "stripe_card",
            stage: "stripe_checkout_api_failed",
            error,
            apiPath: "/api/checkout",
            responseCode: "network_error",
            productId: checkoutProductId,
          });
          throw error;
        }
      }

      const requestId = getPaymentRequestId(response);

      if (response.status === 401) {
        reportPaymentError({
          checkoutAttemptId,
          provider: "stripe",
          entryPoint: "stripe_card",
          stage: "stripe_checkout_api_failed",
          error: new Error("Stripe checkout request was unauthorized"),
          httpStatus: response.status,
          apiPath: "/api/checkout",
          requestId,
          responseCode: "unauthorized",
          productId: checkoutProductId,
        });
        setIsLoading(false);
        setProductId(null);
        setShowSignModal(true);
        return;
      }

      let payload: {
        code?: number;
        message?: string;
        data?: {
          public_key?: string;
          session_id?: string;
          checkout_url?: string;
        };
      };
      try {
        payload = await response.json();
      } catch (error) {
        const recovered = await recoverCheckoutAttempt({
          checkoutAttemptId,
          provider: "stripe",
          productId: checkoutProductId,
        });
        if (recovered?.checkout_url) {
          console.info("[Stripe][Checkout] create_response_recovered", {
            checkoutAttemptId,
            productId: checkoutProductId,
            orderNo: recovered.order_no,
          });
          response = Response.json({ code: 0, data: recovered });
          payload = { code: 0, data: recovered };
        } else {
          reportPaymentError({
            checkoutAttemptId,
            provider: "stripe",
            entryPoint: "stripe_card",
            stage: "stripe_checkout_response_invalid",
            error,
            httpStatus: response.status,
            apiPath: "/api/checkout",
            requestId,
            responseCode: "invalid_json",
            productId: checkoutProductId,
            metadata: {
              response_content_type: response.headers.get("content-type") || undefined,
            },
          });
          throw error;
        }
      }

      const { code, message, data } = payload;
      if (!response.ok || code !== 0) {
        reportPaymentError({
          checkoutAttemptId,
          provider: "stripe",
          entryPoint: "stripe_card",
          stage: "stripe_checkout_response_invalid",
          error: new Error(message || "Stripe checkout failed"),
          httpStatus: response.status,
          apiPath: "/api/checkout",
          requestId,
          responseCode: code ?? response.status,
          productId: checkoutProductId,
        });
        toast.error(message || "checkout failed");
        return;
      }

      const checkout_url = data?.checkout_url;
      if (!checkout_url) {
        const error = new Error("Stripe checkout response is missing required fields");
        reportPaymentError({
          checkoutAttemptId,
          provider: "stripe",
          entryPoint: "stripe_card",
          stage: "stripe_checkout_response_invalid",
          error,
          httpStatus: response.status,
          apiPath: "/api/checkout",
          requestId,
          responseCode: "missing_checkout_url",
          productId: checkoutProductId,
        });
        toast.error("checkout failed");
        return;
      }

      trackAnalyticsEvent("CheckoutCreated", checkoutAnalytics);
      rememberPendingPurchase({
        ...checkoutAnalytics,
        amount_minor: productInfo.amount,
        currency: productInfo.currency,
      });
      trackAnalyticsEvent("CheckoutRedirected", checkoutAnalytics);
      try {
        redirectToCheckout(checkout_url, data.session_id);
      } catch (error) {
        reportPaymentError({
          checkoutAttemptId,
          provider: "stripe",
          entryPoint: "stripe_card",
          stage: "stripe_redirect_failed",
          error,
          apiPath: "/api/checkout",
          requestId,
          responseCode: "checkout_url_assign_failed",
          productId: checkoutProductId,
        });
        throw error;
      }
      return;
    } catch (e) {
      console.log("checkout failed: ", e);
      trackAnalyticsEvent("CheckoutFailed", {
        product_id: checkoutProductId,
        payment_method: "stripe",
        pricing_group: group,
      });
      if (!wasPaymentErrorReported(e)) {
        reportPaymentError({
          checkoutAttemptId,
          provider: "stripe",
          entryPoint: "stripe_card",
          stage: "stripe_client_unexpected_error",
          error: e,
          productId: checkoutProductId,
        });
      }
      toast.error("checkout failed");
    } finally {
      setIsLoading(false);
      setProductId(null);
    }
  };

  return (
    <PayPalPricingProvider
      mode={group === "one-time" ? "order" : "subscription"}
      enabled={Boolean(user)}
    >
    <section id={sectionId ?? undefined} className="relative overflow-hidden bg-[#050505] pb-14 pt-5 text-white md:pb-20 md:pt-8">
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(167,241,117,0.10),transparent_45%),linear-gradient(180deg,#050505_0%,#0d0c0b_54%,#050505_100%)]"></div>
      <div className="landing-wide-shell">
        <div className="relative z-10 mx-auto mb-9 min-h-[164px] max-w-[112rem] overflow-hidden rounded-[24px] border border-[#a7f175]/25 bg-[#121110] shadow-[0_24px_80px_rgba(0,0,0,0.45)] md:min-h-[184px]">
          <div
            className="absolute inset-0 bg-cover bg-[center_55%] opacity-35 grayscale contrast-125"
            style={{ backgroundImage: "url('/images/affinity-studio/studio-macro.webp')" }}
          />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(10,10,9,0.98)_0%,rgba(18,17,16,0.92)_48%,rgba(18,17,16,0.55)_78%,rgba(10,10,9,0.28)_100%)]" />
          <div className="absolute inset-y-0 left-0 w-1.5 bg-[#a7f175]" />

          <div className="relative flex min-h-[164px] max-w-3xl flex-col items-start justify-center px-5 py-6 sm:px-8 md:min-h-[184px] md:px-10">
            <h2 className="max-w-3xl font-serif text-2xl font-bold leading-[1.12] tracking-[-0.02em] text-white sm:text-3xl md:text-[34px]">
              <span className="block text-[#a7f175]">{t("marketing_banner.title_line_1")}</span>
              <span className="block">{t("marketing_banner.title_line_2")}</span>
            </h2>
            <p className="mt-3.5 max-w-3xl text-xs font-medium leading-5 text-[#c8c3ba] sm:text-sm">
              <span className="font-bold text-white">
              {t("marketing_banner.models")}
              </span>
              <span> {t("marketing_banner.description")}</span>
            </p>
          </div>
        </div>

        <div className="relative z-10 mx-auto mb-8 max-w-4xl text-center">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-[#a7f175]/30 bg-[#a7f175]/10 px-4 py-1.5 text-xs font-bold text-[#a7f175] shadow-sm">
            <span className="h-1.5 w-1.5 rounded-full bg-[#a7f175]" />
            <span>Affinity Studio Plans</span>
          </div>
          <Heading className="mb-4 text-balance font-serif text-4xl font-bold leading-[1.04] tracking-[-0.025em] text-white md:text-5xl">
            {t('title')}
          </Heading>
          <p className="mx-auto max-w-3xl text-base leading-7 text-slate-400 md:text-lg md:leading-8">
            {t('description')}
          </p>
        </div>

        <div id="pricing-plans" className="flex scroll-mt-24 flex-col items-center gap-2">
          {groups && groups.length > 0 && (
            <div className="relative z-10 mx-auto mb-4 flex h-14 max-w-full items-center rounded-full border border-white/10 bg-white/[0.05] p-1.5 shadow-lg shadow-black/30 backdrop-blur md:max-w-2xl">
              <RadioGroup
                value={group}
                className={"grid h-full w-full grid-cols-3 gap-1"}
                onValueChange={(value) => {
                  setGroup(value);
                }}
              >
                {groups.map((item: any, i: number) => {
                  return (
                    <div
                      key={i}
                      className='h-full rounded-full transition-all duration-300 hover:bg-white/[0.05] has-[button[data-state="checked"]]:bg-emerald-500 has-[button[data-state="checked"]]:shadow-md has-[button[data-state="checked"]]:shadow-emerald-950/20'
                      onClick={() => setGroup(item.name)}
                    >
                      <RadioGroupItem
                        value={item.name || ""}
                        id={item.name}
                        className="peer sr-only"
                      />
                      <Label
                        htmlFor={item.name}
                        className="flex h-full cursor-pointer items-center justify-center gap-1 px-3 text-xs font-black text-slate-400 transition-all duration-300 hover:text-white peer-data-[state=checked]:text-white sm:gap-2 sm:px-4 sm:text-sm md:px-6"
                        onClick={(e) => {
                          e.preventDefault();
                          setGroup(item.name);
                        }}
                      >
                        {item.title}
                        {item.label && (
                          <Badge
                            variant="outline"
                            className="ml-1 hidden border-emerald-200 bg-emerald-50 px-2 text-xs font-bold text-emerald-700 sm:inline-flex"
                          >
                            {item.label}
                          </Badge>
                        )}
                      </Label>
                    </div>
                  );
                })}
              </RadioGroup>
            </div>
          )}
          {/* Cancel anytime tip - only show for subscriptions */}
          {group !== "one-time" && (
            <div className="relative z-10 mb-8">
              <Badge className="rounded-full bg-emerald-50 px-3 py-2 font-bold text-emerald-700 shadow-none ring-1 ring-emerald-200">
                <Icon name="RiCheckboxCircleFill" className="mr-2 size-4 text-emerald-600" />
                {t('cancel_anytime')}
              </Badge>
            </div>
          )}
          <div
            className={`mx-auto mt-0 grid w-full gap-4 xl:gap-5 2xl:gap-6 ${
              group === "one-time"
                ? "max-w-[112rem] grid-cols-1 sm:grid-cols-2 xl:grid-cols-4"
                : "max-w-[112rem] grid-cols-1 md:grid-cols-2 lg:grid-cols-3"
            }`}
          >
            {currentPlans.map((plan: any, index: number) => {
              // 使用索引映射获取原始索引，以便正确获取 productInfo
              const originalIndex = indexMap[index] ?? index;
              const productInfo = group === "monthly" ? productData.monthly[originalIndex] : 
                                group === "yearly" ? productData.yearly[originalIndex] : 
                                productData["one-time"][originalIndex];
              const isFeatured = Boolean(productInfo?.is_featured);
              const isMiddlePlan = group !== "one-time" && currentPlans.length === 3 && index === 1;
              const monthlyReference =
                group === "yearly" ? productData.monthly[originalIndex] : null;
              const displayedAmount =
                group === "yearly" ? productInfo.amount / 12 : productInfo.amount;
              const displayedPrice = new Intl.NumberFormat("en-US", {
                style: "currency",
                currency: productInfo.currency.toUpperCase(),
                minimumFractionDigits: 2,
              }).format(displayedAmount / 100);
              const monthlyReferencePrice = monthlyReference
                ? new Intl.NumberFormat("en-US", {
                    style: "currency",
                    currency: monthlyReference.currency.toUpperCase(),
                    minimumFractionDigits: 2,
                  }).format(monthlyReference.amount / 100)
                : null;
              const chargedAmount = new Intl.NumberFormat("en-US", {
                style: "currency",
                currency: productInfo.currency.toUpperCase(),
                minimumFractionDigits: 2,
              }).format(productInfo.amount / 100);
              const yearlyDiscountPercent =
                group === "yearly" && monthlyReference
                  ? Math.round(
                      (1 - productInfo.amount / (monthlyReference.amount * 12)) *
                        100,
                    )
                  : null;
              const yearlyPayPercent =
                yearlyDiscountPercent !== null
                  ? 100 - yearlyDiscountPercent
                  : null;
              const yearlySavings =
                group === "yearly" && monthlyReference
                  ? monthlyReference.amount * 12 - productInfo.amount
                  : null;
              const formattedYearlySavings =
                yearlySavings !== null
                  ? new Intl.NumberFormat("en-US", {
                      style: "currency",
                      currency: productInfo.currency.toUpperCase(),
                      maximumFractionDigits: 0,
                    }).format(yearlySavings / 100)
                  : null;
              const { images: imageOutputs } =
                getPricingOutputEstimates(productInfo.credits);
              const isEnterprisePlan =
                productInfo.product_id === "business_monthly" ||
                productInfo.product_id === "business_yearly";
              const billingNote =
                group === "yearly"
                  ? t("billing.yearly", { amount: chargedAmount })
                  : group === "monthly"
                    ? t("billing.monthly")
                    : t("billing.one_time");
              const cardTone =
                group === "one-time"
                  ? [
                      "border-cyan-300/25 bg-gradient-to-b from-[#13272a] via-[#0d181a] to-[#080c0d]",
                      "border-lime-300/50 bg-gradient-to-b from-[#2a3519] via-[#182112] to-[#0b0f09] shadow-[0_28px_90px_rgba(163,230,53,0.12)]",
                      "border-violet-300/30 bg-gradient-to-b from-[#2a2035] via-[#17121e] to-[#0c0910]",
                      "border-amber-300/30 bg-gradient-to-b from-[#302719] via-[#1b160f] to-[#0e0b08]",
                    ][index]
                  : isEnterprisePlan
                    ? "border-amber-300/55 bg-gradient-to-b from-[#263422] via-[#13241c] to-[#090f0c] shadow-[0_30px_110px_rgba(251,191,36,0.13)] ring-1 ring-amber-200/10"
                  : index === 0
                    ? "border-white/15 bg-gradient-to-b from-[#202422] to-[#0b0e0d]"
                    : index === 1
                      ? "border-lime-300/55 bg-gradient-to-b from-[#293419] via-[#182112] to-[#0b0f09] shadow-[0_28px_100px_rgba(163,230,53,0.15)]"
                      : "border-emerald-300/35 bg-gradient-to-b from-[#12392f] via-[#10261f] to-[#08100d] shadow-[0_28px_100px_rgba(16,185,129,0.12)]";
              const outputTone =
                index === 1
                  ? "border-lime-200/15 bg-lime-100/[0.08]"
                  : "border-white/10 bg-white/[0.055]";
              const buttonTone =
                index === 1
                  ? "bg-[#c8ff19] text-[#111608] shadow-[0_5px_0_#6f8f00] hover:bg-[#d7ff55]"
                  : group === "one-time" && index === 2
                    ? "bg-violet-300 text-violet-950 shadow-[0_5px_0_#6d28d9] hover:bg-violet-200"
                    : group === "one-time" && index === 3
                      ? "bg-amber-300 text-amber-950 shadow-[0_5px_0_#b45309] hover:bg-amber-200"
                  : index === 2
                    ? "bg-emerald-300 text-emerald-950 shadow-[0_5px_0_#047857] hover:bg-emerald-200"
                    : "bg-white text-slate-950 shadow-[0_5px_0_#9ca3af] hover:bg-slate-100";
              const coreFeatures = Array.isArray(plan.features)
                ? plan.features
                : [];
              
              return (
                <div
                  key={productInfo.product_id}
                  onClick={() => trackPlanSelected(productInfo)}
                  className={`relative flex h-full w-full flex-col overflow-hidden rounded-[26px] border text-white transition duration-300 hover:-translate-y-1 ${cardTone} ${
                    isMiddlePlan ? "lg:-translate-y-3 lg:hover:-translate-y-4" : ""
                  }`}
                >
                  {isFeatured && (
                    <div className="flex h-10 items-center justify-center bg-[#c8ff19] px-4 text-xs font-black uppercase tracking-[0.12em] text-[#111608]">
                      <Sparkles className="mr-2 h-4 w-4" />
                      {t("comparison.most_popular")}
                    </div>
                  )}
                  <div className="flex h-full flex-col p-4 md:p-5">
                    <div className="mb-4 flex min-h-[58px] items-start justify-between gap-3">
                      <div>
                        <h3 className="text-2xl font-black uppercase tracking-[-0.04em] text-white">
                          {plan.title}
                        </h3>
                        {plan.description && (
                          <p className="mt-1 text-xs leading-5 text-white/50">
                            {plan.description}
                          </p>
                        )}
                      </div>
                      <div className="flex max-w-[52%] shrink-0 flex-col items-end gap-2">
                        {yearlyDiscountPercent !== null && yearlyPayPercent !== null && (
                          <span className="rounded-md bg-[#ff3d78] px-2 py-1 text-right text-[11px] font-black uppercase leading-4 text-white">
                            {t("discount_label", {
                              payPercent: yearlyPayPercent,
                              savePercent: yearlyDiscountPercent,
                            })}
                          </span>
                        )}
                        {SHOW_ENTERPRISE_UNLIMITED && isEnterprisePlan && (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200/70 bg-amber-300 px-2.5 py-1 text-right text-[10px] font-black uppercase leading-4 tracking-[0.04em] text-[#211605] shadow-[0_0_22px_rgba(251,191,36,0.28)]">
                            <Infinity className="h-3.5 w-3.5 shrink-0" />
                            <span>{t("enterprise_unlimited.top_badge")}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className={`mb-4 rounded-2xl border p-4 ${outputTone}`}>
                      <div className="flex items-center gap-2 text-sm font-black text-white">
                        <Sparkles className="h-4 w-4 text-lime-300" />
                        {group === "monthly"
                          ? t("comparison.credits_month", {
                              count: productInfo.credits.toLocaleString(locale),
                            })
                          : group === "yearly"
                            ? t("comparison.credits_year", {
                                count: productInfo.credits.toLocaleString(locale),
                              })
                            : t("comparison.credits_once", {
                                count: productInfo.credits.toLocaleString(locale),
                              })}
                      </div>
                      <div className="mt-3 space-y-1 border-l border-white/15 pl-4 text-xs font-semibold leading-5 text-white/55">
                        <p>
                          {t("comparison.image_generations", {
                            count: imageOutputs.toLocaleString(locale),
                          })}
                        </p>
                      </div>
                    </div>

                    <div className="mb-3 flex items-end gap-2">
                      {group === "yearly" && monthlyReferencePrice && (
                        <span className="pb-1 text-lg font-bold text-white/35 line-through">
                          {monthlyReferencePrice}
                        </span>
                      )}
                      <span className="text-4xl font-black tracking-[-0.055em] text-white md:text-[44px]">
                        {displayedPrice}
                      </span>
                      {group !== "one-time" && (
                        <span className="pb-1.5 text-xs font-bold text-white/50">
                          {t("per_month")}
                        </span>
                      )}
                    </div>
                    <p className="mb-4 min-h-5 text-xs font-semibold text-white/40">
                      {billingNote}
                    </p>

                    <div className="mb-5">
                      <div className="space-y-3">
                        {STRIPE_CHECKOUT_ENABLED && (
                          <Button
                            className={`pointer-events-auto relative z-10 flex w-full items-center justify-center rounded-xl py-6 text-base font-black transition duration-200 active:translate-y-1 active:shadow-none ${buttonTone}`}
                            disabled={isLoading}
                            onClick={() => {
                              if (!isLoading) handleCheckout(originalIndex);
                            }}
                          >
                            {isLoading && productId === productInfo.product_id ? (
                              <>
                                <span>{plan.button_title}</span>
                                <Loader className="ml-2 h-4 w-4 animate-spin" />
                              </>
                            ) : (
                              <span>{plan.button_title}</span>
                            )}
                          </Button>
                        )}
                        {PAYPAL_ENTRY_VISIBLE && user && (
                          <PayPalPricingCheckout
                            mode={group === "one-time" ? "order" : "subscription"}
                            productId={productInfo.product_id}
                            isAuthenticated
                            onRequireLogin={() => setShowSignModal(true)}
                            analyticsContext={createCheckoutAnalyticsContext({
                              ...(showPricingModal ? pricingModalContext : null),
                              source:
                                showPricingModal
                                  ? pricingModalContext?.source || "pricing_modal"
                                  : "pricing_page",
                              pricing_surface: showPricingModal ? "modal" : "pricing_page",
                              modal_variant: showPricingModal ? "default" : undefined,
                              pricing_group: group,
                              product_id: productInfo.product_id,
                              payment_method: "paypal",
                            })}
                            amountMinor={productInfo.amount}
                            currency={productInfo.currency}
                          />
                        )}
                        <ClinkPricingCheckout productId={productInfo.product_id} />
                        <DodoPricingCheckout
                          productId={productInfo.product_id}
                          amountMinor={productInfo.amount}
                          currency={productInfo.currency}
                          analyticsContext={createCheckoutAnalyticsContext({
                            ...(showPricingModal ? pricingModalContext : null),
                            source:
                              showPricingModal
                                ? pricingModalContext?.source || "pricing_modal"
                                : "pricing_page",
                            pricing_surface: showPricingModal ? "modal" : "pricing_page",
                            modal_variant: showPricingModal ? "default" : undefined,
                            pricing_group: group,
                            product_id: productInfo.product_id,
                            payment_method: "dodo",
                          })}
                        />
                        <AnywayPricingCheckout
                          productId={productInfo.product_id}
                          amountMinor={productInfo.amount}
                          currency={productInfo.currency}
                        />
                        <WaffoPricingCheckout
                          productId={productInfo.product_id}
                          isAuthenticated={Boolean(user)}
                          onRequireLogin={() => setShowSignModal(true)}
                          featured={Boolean(productInfo.is_featured)}
                        />
                      </div>
                      <div className="mt-3 rounded-xl border border-white/10 bg-black/15 px-3 py-2 text-center text-xs text-white/45">
                        {formattedYearlySavings
                          ? t("comparison.save_vs_monthly", {
                              amount: formattedYearlySavings,
                            })
                          : group === "one-time"
                            ? t("comparison.no_recurring")
                            : t("checkout_reassurance")}
                      </div>
                    </div>

                    {SHOW_ENTERPRISE_UNLIMITED && isEnterprisePlan && (
                      <section className="relative mb-5 overflow-hidden rounded-2xl border border-amber-300/45 bg-[#10120f] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_18px_42px_rgba(245,158,11,0.12)]">
                        <div className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-[radial-gradient(circle_at_top_right,rgba(251,191,36,0.22),transparent_58%)]" />

                        <div className="relative border-b border-amber-200/15 bg-[linear-gradient(110deg,rgba(120,79,8,0.45),rgba(40,32,15,0.52)_55%,rgba(12,17,14,0.6))] px-4 py-3.5">
                          <div className="flex items-start gap-3">
                            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-amber-300 text-[#211605] shadow-[0_0_24px_rgba(251,191,36,0.2)]">
                              <Crown className="h-5 w-5" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="text-[10px] font-black uppercase tracking-[0.15em] text-amber-200/75">
                                  {t("enterprise_unlimited.eyebrow")}
                                </p>
                                <span className="rounded-full border border-amber-200/25 bg-black/25 px-2 py-0.5 text-[8px] font-black uppercase tracking-[0.08em] text-amber-200">
                                  {t("enterprise_unlimited.enterprise_only")}
                                </span>
                              </div>
                              <h4 className="mt-1 text-base font-black leading-5 text-white">
                                {t("enterprise_unlimited.title")}
                              </h4>
                            </div>
                          </div>
                          <p className="mt-2.5 text-[11px] font-medium leading-4 text-white/55">
                            {t("enterprise_unlimited.subtitle")}
                          </p>
                        </div>

                        <div className="relative divide-y divide-white/[0.07] px-3">
                          {[
                            {
                              label: t("enterprise_unlimited.nano_banana_2"),
                              icon: ImageIcon,
                            },
                            {
                              label: t("enterprise_unlimited.gpt_image_2"),
                              icon: Sparkles,
                            },
                            {
                              label: t("enterprise_unlimited.background_remover"),
                              icon: Eraser,
                            },
                            {
                              label: t("enterprise_unlimited.image_upscaler"),
                              icon: ScanLine,
                            },
                          ].map(({ label, icon: BenefitIcon }) => (
                            <div
                              className="flex min-h-11 items-center justify-between gap-3 px-1 py-2"
                              key={label}
                            >
                              <span className="flex min-w-0 items-center gap-2.5 text-xs font-bold leading-4 text-white/85">
                                <BenefitIcon className="h-4 w-4 shrink-0 text-amber-300" />
                                <span className="min-w-0 break-words">{label}</span>
                              </span>
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-300/45 bg-amber-300/10 px-2 py-1 text-[9px] font-black uppercase leading-3 text-amber-200">
                                <Infinity className="h-3 w-3" />
                                <span>{t("enterprise_unlimited.unlimited")}</span>
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="relative flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-white/[0.07] bg-white/[0.025] px-4 py-2.5 text-[9px] font-semibold leading-4 text-white/40">
                          <span>{t("enterprise_unlimited.one_image")}</span>
                          <span aria-hidden="true">·</span>
                          <span>{t("enterprise_unlimited.fair_use")}</span>
                        </div>
                      </section>
                    )}

                    {coreFeatures.length > 0 && (
                      <div className="mb-4 border-t border-white/10 pt-4">
                        <p className="mb-3 text-xs font-black uppercase tracking-[0.12em] text-white/80">
                          {t("comparison.core_features")}
                        </p>
                        <ul className="space-y-2">
                          {coreFeatures.map((feature: string, fi: number) => (
                            <li className="flex items-start gap-2 text-xs leading-5 text-white/65" key={`feature-${fi}`}>
                              <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lime-300" />
                              <span>{feature}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="mt-auto space-y-3">
                        {(!isEnterprisePlan || !SHOW_ENTERPRISE_UNLIMITED) && (
                        <div className="overflow-hidden rounded-2xl border border-emerald-300/15 bg-gradient-to-br from-emerald-300/15 to-lime-300/[0.06]">
                          <div className="flex items-center gap-2 border-b border-white/10 px-4 py-3 text-xs font-black uppercase tracking-[0.1em] text-white">
                            <ImageIcon className="h-4 w-4 text-lime-300" />
                            {t("comparison.image_models")}
                          </div>
                          {[
                            t("models_included.nano_banana"),
                            t("models_included.gpt_image_2"),
                            t("models_included.image_upscaler"),
                            t("models_included.watermark_remover"),
                            t("models_included.background_remover"),
                          ].map((model) => (
                            <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3 last:border-0" key={model}>
                              <span className="flex items-center gap-2 text-xs font-bold text-white/80">
                                <Check className="h-3.5 w-3.5 text-lime-300" />
                                {model}
                              </span>
                              <span className="rounded bg-[#c8ff19] px-2 py-1 text-[10px] font-black text-[#111608]">
                                {t("comparison.full_access")}
                              </span>
                            </div>
                          ))}
                        </div>
                        )}
                      </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="relative z-10 mt-8 text-center text-sm text-slate-500">
            <span>{t("manage_subscription_prefix")}</span>{" "}
            <Link
              href="/my-subscription"
              className="font-semibold text-white underline decoration-emerald-400 underline-offset-4"
            >
              <span>{t("manage_subscription_link")}</span>
            </Link>
          </div>
        </div>
      </div>
      <style jsx global>{`
        @keyframes middleGlow {
          0% {
            opacity: 0.45;
            transform: scale(1);
          }
          40% {
            opacity: 0.9;
            transform: scale(1.05);
          }
          100% {
            opacity: 0.45;
            transform: scale(1);
          }
        }
        @keyframes middleSheen {
          0% {
            transform: translateX(-80%);
            opacity: 0;
          }
          20% {
            opacity: 1;
          }
          55% {
            transform: translateX(80%);
            opacity: 0;
          }
          100% {
            opacity: 0;
          }
        }
        .animate-middleGlow {
          animation: middleGlow 5s ease-in-out infinite;
        }
        .animate-middleSheen {
          animation: middleSheen 1.8s ease-in-out infinite;
        }
        @keyframes featuredPulse {
          0% {
            opacity: 0.45;
            box-shadow: 0 0 0 0 rgba(5, 150, 105, 0.35);
          }
          50% {
            opacity: 0.95;
            box-shadow: 0 0 0 8px rgba(5, 150, 105, 0);
          }
          100% {
            opacity: 0.45;
            box-shadow: 0 0 0 0 rgba(5, 150, 105, 0);
          }
        }
        @keyframes featuredSweep {
          0% {
            background-position: -120% 50%;
          }
          50% {
            background-position: 120% 50%;
          }
          100% {
            background-position: 220% 50%;
          }
        }
        .animate-featuredPulse {
          animation: featuredPulse 1.9s ease-in-out infinite;
        }
        .animate-featuredSweep {
          animation: featuredSweep 1.6s ease-in-out infinite;
        }
      `}</style>
    </section>
    </PayPalPricingProvider>
  );
}
