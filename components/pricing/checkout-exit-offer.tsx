"use client";

import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { collectDeviceInfo } from "@/lib/device-info";
import { getPaymentProduct } from "@/lib/payment/catalog";
import {
  CHECKOUT_EXIT_EVENT,
  consumeCheckoutExitCandidate,
  parseCheckoutExitReturn,
  prepareCheckoutExitReturn,
  type CheckoutExitProvider,
  type CheckoutExitCandidate,
} from "@/lib/payment/checkout-exit-return";
import { restartCheckoutFromExitOffer } from "@/lib/payment/checkout-exit-adapter";
import { Loader2, TicketPercent } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { isPaymentEntryVisible } from "@/lib/payment/checkout-visibility";

const OFFER_DURATION_SECONDS = 10 * 60;
const DISPLAY_SAVINGS_PERCENT = 30;
type ExitOffer = {
  checkoutAttemptId: string;
  productId: string;
  provider: CheckoutExitProvider;
  issuedAt: number;
  expiresAt: number;
};

function cleanCheckoutReturnUrl() {
  const url = new URL(window.location.href);
  ["from", "status", "checkout_attempt_id", "product_id", "payment_provider", "checkout_issued_at"].forEach((key) =>
    url.searchParams.delete(key),
  );
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

function formatMoney(amount: number, currency: string, locale: string) {
  const formatter = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: currency.toUpperCase(),
  });
  const exponent = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(amount / (10 ** exponent));
}

export default function CheckoutExitOffer() {
  const locale = useLocale();
  const t = useTranslations("checkout_exit_offer");
  const [offer, setOffer] = useState<ExitOffer | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(OFFER_DURATION_SECONDS);
  const [isLoading, setIsLoading] = useState(false);

  const activateOffer = useCallback(({
    checkoutAttemptId,
    productId,
    provider,
    issuedAt,
  }: CheckoutExitCandidate) => {
    if (
      !checkoutAttemptId ||
      !getPaymentProduct(productId) ||
      !isPaymentEntryVisible(provider)
    ) return;

    const shownKey = `checkout_exit_offer_shown:${checkoutAttemptId}`;
    try {
      if (sessionStorage.getItem(shownKey)) return;
      sessionStorage.setItem(shownKey, "1");
    } catch {
      // Storage is only a presentation guard.
    }

    setSecondsLeft(OFFER_DURATION_SECONDS);
    setOffer({
      checkoutAttemptId,
      productId,
      provider,
      issuedAt,
      expiresAt: Date.now() + OFFER_DURATION_SECONDS * 1000,
    });
  }, []);

  useEffect(() => {
    const returned = parseCheckoutExitReturn(window.location.search);
    if (!returned) return;
    cleanCheckoutReturnUrl();
    const candidate = consumeCheckoutExitCandidate(returned);
    if (candidate) activateOffer(candidate);
  }, [activateOffer]);

  useEffect(() => {
    const showAfterBackNavigation = (event?: PageTransitionEvent) => {
      const navigation = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      if (!event?.persisted && navigation?.type !== "back_forward") return;
      const candidate = consumeCheckoutExitCandidate();
      if (candidate) activateOffer(candidate);
    };
    showAfterBackNavigation();
    window.addEventListener("pageshow", showAfterBackNavigation);
    return () => window.removeEventListener("pageshow", showAfterBackNavigation);
  }, [activateOffer]);

  useEffect(() => {
    const handleCheckoutExit = (event: Event) => {
      const detail = (event as CustomEvent<CheckoutExitCandidate>).detail;
      if (!detail) return;
      const candidate = consumeCheckoutExitCandidate(detail);
      if (candidate) activateOffer(candidate);
    };
    window.addEventListener(CHECKOUT_EXIT_EVENT, handleCheckoutExit);
    return () => window.removeEventListener(CHECKOUT_EXIT_EVENT, handleCheckoutExit);
  }, [activateOffer]);

  useEffect(() => {
    if (!offer) return;
    const update = () => {
      setSecondsLeft(Math.max(0, Math.ceil((offer.expiresAt - Date.now()) / 1000)));
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [offer]);

  const product = useMemo(
    () => (offer ? getPaymentProduct(offer.productId) : undefined),
    [offer],
  );
  const savings = product
    ? formatMoney(
        Math.round(product.amount * (DISPLAY_SAVINGS_PERCENT / 100)),
        product.currency,
        locale,
      )
    : "";
  const minutes = Math.floor(secondsLeft / 60).toString();
  const seconds = (secondsLeft % 60).toString().padStart(2, "0");

  const continueCheckout = useCallback(async () => {
    if (!offer || !product || secondsLeft <= 0 || isLoading) return;
    setIsLoading(true);
    try {
      const nextAttempt = prepareCheckoutExitReturn({
        currentUrl: window.location.href,
        productId: product.product_id,
        provider: offer.provider,
      });
      const deviceInfo = collectDeviceInfo();
      const { checkoutUrl } = await restartCheckoutFromExitOffer({
        provider: offer.provider,
        product,
        checkoutAttemptId: nextAttempt.candidate.checkoutAttemptId,
        cancelUrl: nextAttempt.cancelUrl,
        deviceInfo,
      });
      if (!checkoutUrl) throw new Error("Checkout adapter returned no URL");
      window.location.assign(checkoutUrl);
    } catch (error) {
      console.error("[Checkout Exit Offer] checkout failed", error);
      toast.error(<span>{t("checkout_failed")}</span>);
      setIsLoading(false);
    }
  }, [isLoading, offer, product, secondsLeft, t]);

  if (!offer || !product) return null;

  return (
    <Dialog open={Boolean(offer)} onOpenChange={(open) => !open && setOffer(null)}>
      <DialogContent
        closeLabel={t("close")}
        overlayClassName="bg-foreground/70 backdrop-blur-[2px]"
        className="max-h-[calc(100dvh-24px)] w-[calc(100vw-24px)] max-w-[560px] gap-0 overflow-y-auto rounded-[28px] border border-primary/25 bg-background p-0 text-foreground shadow-2xl sm:rounded-[34px] [&>button]:right-4 [&>button]:top-4 [&>button]:z-20 [&>button]:grid [&>button]:size-11 [&>button]:place-items-center [&>button]:rounded-full [&>button]:bg-muted [&>button]:opacity-70 hover:[&>button]:opacity-100"
      >
        <div className="bg-[radial-gradient(circle_at_82%_4%,hsl(var(--primary)/0.2),transparent_34%),radial-gradient(circle_at_15%_8%,hsl(var(--accent)/0.8),transparent_38%)] px-5 pb-6 pt-8 sm:px-9 sm:pb-9 sm:pt-10">
          <div className="mx-auto grid size-16 place-items-center rounded-2xl bg-primary/12 text-primary shadow-sm ring-1 ring-primary/20 sm:size-[72px]">
            <TicketPercent aria-hidden="true" className="size-9 sm:size-10" />
          </div>

          <div className="mt-5 text-center sm:mt-6">
            <DialogTitle className="gt-mobile-safe text-balance text-[26px] font-black leading-tight tracking-tight sm:text-4xl">
              <span>{t("title", { amount: savings })}</span>
            </DialogTitle>
            <DialogDescription className="gt-mobile-safe mt-2 text-base font-semibold leading-6 text-muted-foreground sm:text-lg">
              <span className="font-black tabular-nums text-primary" translate="no">
                {minutes}:{seconds}
              </span>{" "}
              <span>{t("expires")}</span>
            </DialogDescription>
          </div>

          <div className="relative mt-7 overflow-hidden rounded-2xl border border-primary/25 bg-card shadow-[inset_0_0_0_1px_hsl(var(--primary)/0.06)] sm:mt-9">
            <span className="absolute -left-3 top-1/2 size-6 -translate-y-1/2 rounded-full border-r border-primary/20 bg-background" />
            <span className="absolute -right-3 top-1/2 size-6 -translate-y-1/2 rounded-full border-l border-primary/20 bg-background" />
            <div className="grid min-h-[132px] grid-cols-1 items-center sm:grid-cols-[0.9fr_1.1fr]">
              <div className="border-b border-dashed border-primary/25 px-5 py-5 text-center sm:border-b-0 sm:border-r sm:px-8 sm:py-6">
                <span className="gt-mobile-safe block text-xs font-black uppercase tracking-[0.16em] text-muted-foreground">
                  <span>{t("discount")}</span>
                </span>
                <strong className="mt-1 block text-3xl font-black text-primary sm:text-4xl" translate="no">
                  {savings}
                </strong>
              </div>
              <div className="min-w-0 px-5 py-6 sm:px-8">
                <strong className="gt-mobile-safe block text-xl font-black text-foreground sm:text-2xl">
                  <span>{t("limited_offer")}</span>
                </strong>
                <span className="gt-mobile-safe mt-1 block text-sm font-semibold leading-5 text-muted-foreground sm:text-base">
                  <span>{t("leaving_expires")}</span>
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={continueCheckout}
            disabled={isLoading || secondsLeft <= 0}
            className="gt-mobile-safe mt-7 flex min-h-14 w-full items-center justify-center gap-2 whitespace-normal rounded-2xl bg-primary px-5 py-3 text-center text-base font-black leading-6 text-primary-foreground shadow-lg shadow-primary/20 transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-55 sm:min-h-16 sm:text-lg"
          >
            {isLoading && <Loader2 aria-hidden="true" className="size-5 shrink-0 animate-spin" />}
            <span>{secondsLeft > 0 ? t("continue_checkout") : t("expired")}</span>
          </button>
          <button
            type="button"
            onClick={() => setOffer(null)}
            className="gt-mobile-safe mt-3 flex min-h-12 w-full items-center justify-center whitespace-normal px-4 py-2 text-center text-sm font-bold leading-5 text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span>{t("decline")}</span>
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
