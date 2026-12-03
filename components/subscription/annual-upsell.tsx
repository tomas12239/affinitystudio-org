"use client";
import { checkoutCancelUrl, redirectToCheckout } from "@/lib/payment/checkout-return";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import { annualPromotionBlocked, useAnnualPromotionPriority } from "./annual-promotion-priority";
import { useLocale } from "next-intl";
import { useAppContext } from "@/contexts/app";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ArrowUpRight, Check, Sparkles } from "lucide-react";
import type {
  AnnualOffer,
  AnnualOfferQuote,
} from "@/lib/billing/annual-offer-policy";

const Context = createContext<{ offer: AnnualOffer | null; ready: boolean; open: () => void }>({
  offer: null,
  ready: false,
  open: () => {},
});
const button =
  "flex min-h-[52px] h-auto w-full items-center justify-center gap-3 whitespace-normal rounded-xl bg-[#22e5bd] px-5 py-3 text-center text-sm font-bold leading-relaxed text-[#00372d] hover:bg-[#56f2d2] disabled:opacity-50";
export const useAnnualCampaignState = () => useContext(Context);
export function AnnualUpsellProvider({ children }: { children: ReactNode }) {
  const { user, showSignModal, showPricingModal, showFeedback } = useAppContext();
  const pathname = usePathname();
  const excludedPage = /\/(?:pricing|auth|login|pay-success|my-subscription|my-orders|my-credits)(?:\/|$)/.test(pathname);
  const locale = useLocale();
  const zh = locale.startsWith("zh");
  const [loaded, setLoaded] = useState<{
    owner: string;
    offer: AnnualOffer | null;
  } | null>(null);
  const owner = user?.uuid || "";
  const offer = loaded?.owner === owner ? loaded.offer : null;
  const [opened, setOpened] = useState(false),
    [step, setStep] = useState<"offer" | "confirm">("offer");
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const currentOwner = useRef(owner);
  currentOwner.current = owner;
  const key = `annual-upsell-dismissed:v1:${owner}`;
  const money = (n: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: offer?.quote.currency || "USD",
    }).format(n / 100);
  const date = (s: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
      new Date(s),
    );
  useEffect(() => {
    let active = true;
    setOpened(false);
    setLoaded(null);
    setError("");
    if (!owner) return;
    fetch("/api/subscription/annual/offer", {
      method: "POST",
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) throw Error("unavailable");
        return r.json();
      })
      .then((body) => {
        if (!active) return;
        setLoaded({ owner, offer: body.offer });

      })
      .catch(() => { if (active) setLoaded({owner, offer: null}); });
    return () => {
      active = false;
    };
  }, [owner, key]);
  // Billing page actions invalidate all placements on the next focus or explicit update.
  useEffect(() => {
    const sync = () => {
      if (!owner) return;
      fetch("/api/subscription/annual/offer", {
        method: "POST",
        cache: "no-store",
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((b) => {
          if (b && currentOwner.current === owner)
            setLoaded({ owner, offer: b.offer });
        })
        .catch(() => {});
    };
    window.addEventListener("annual-billing-updated", sync);
    window.addEventListener("focus", sync);
    let count = 0;
    const timer =
      offer && ["submitting", "awaiting_payment"].includes(offer.quote.state)
        ? window.setInterval(() => {
            if (++count <= 10) sync();
            else window.clearInterval(timer);
          }, 3000)
        : undefined;
    return () => {
      window.removeEventListener("annual-billing-updated", sync);
      window.removeEventListener("focus", sync);
      if (timer) window.clearInterval(timer);
    };
  }, [owner, offer?.quote.state]);
  useAnnualPromotionPriority({
    owner, eligible: !!offer && offer.quote.state === "quoted" && !excludedPage,
    blocked: !!showSignModal || !!showPricingModal || !!showFeedback,
    opened, busy,
    onOpen: () => { setStep("offer"); setOpened(true); },
    onSuspend: () => setOpened(false),
  });
  const close = () => {
    if (busy) return;
    setOpened(false);
    try {
      localStorage.setItem(key, String(Date.now()));
    } catch {}
  };
  const open = () => {
    if (showSignModal || showPricingModal || showFeedback || annualPromotionBlocked()) return;
    setStep("offer");
    setError("");
    setOpened(true);
  };
  const review = async () => {
    if (!offer) return;
    if (offer.mode === "preview" || offer.action === "create_checkout") {
      setStep("confirm");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/subscription/annual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "preview",
          subscriptionId: offer.subscriptionId,
        }),
      });
      if (!r.ok) throw Error();
      const quote: AnnualOfferQuote = await r.json();
      if (currentOwner.current !== owner) return;
      setLoaded({ owner, offer: { ...offer, quote } });
      setStep("confirm");
    } catch {
      setError(
        zh
          ? "暂时无法获取报价，请刷新后重试。"
          : "Unable to load a fresh quote. Please refresh and try again.",
      );
    } finally {
      setBusy(false);
    }
  };
  const confirm = async () => {
    if (!offer || offer.mode !== "live" || busy) return;
    setBusy(true);
    setError("");
    try {
      if (offer.action === "create_checkout") {
        const r = await fetch("/api/checkout", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            product_id: "starter_yearly",
            cancel_url: checkoutCancelUrl(),
            annual_offer: true,
            checkout_attempt_id: crypto.randomUUID(),
          }),
        });
        const body = await r.json();
        if (!r.ok || body.code !== 0 || !body.data?.checkout_url) throw Error();
        redirectToCheckout(body.data.checkout_url, body.data.session_id);
        return;
      }
      const r = await fetch("/api/subscription/annual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm", changeId: offer.quote.id }),
      });
      if (!r.ok) throw Error();
      const quote = await r.json();
      if (currentOwner.current !== owner) return;
      setLoaded({ owner, offer: { ...offer, quote } });
      setOpened(false);
      if (quote.paymentUrl) window.location.assign(quote.paymentUrl);
      window.dispatchEvent(new Event("annual-billing-updated"));
    } catch {
      setError(
        zh
          ? "结果尚未确认，请刷新订阅页面查看状态，不要重复购买。"
          : "The result is not confirmed. Refresh Billing to check its status before trying again.",
      );
      // A lost response may still have scheduled the change; refresh authoritative state.
      window.dispatchEvent(new Event("annual-billing-updated"));
    } finally {
      setBusy(false);
    }
  };
  const q = offer?.quote;
  const pack = offer?.action === "create_checkout";
  return (
    <Context.Provider value={{ offer, open, ready: !owner || loaded?.owner === owner }}>
      {children}
      <Dialog
        open={opened && !!offer && q?.state === "quoted"}
        onOpenChange={(v) => {
          if (!v) close();
        }}
      >
        <DialogContent
          data-annual-dialog="true"
          overlayClassName="z-[80]"
          className="z-[81] w-[calc(100%-24px)] max-w-[800px] max-h-[calc(100dvh-40px)] gap-0 overflow-hidden rounded-3xl border-[#24574a] bg-[#071b15] p-0 text-[#ecfdf5] [&>button]:right-3 [&>button]:top-3 [&>button]:z-20 [&>button]:grid [&>button]:h-11 [&>button]:w-11 [&>button]:place-items-center [&>button]:rounded-full [&>button]:bg-[#00372d] [&>button]:text-emerald-50"
          onInteractOutside={(e) => {
            if (busy) e.preventDefault();
          }}
          onEscapeKeyDown={(e) => {
            if (busy) e.preventDefault();
          }}
        >
          <div className="grid max-h-[calc(100dvh-40px)] overflow-y-auto sm:grid-cols-[.8fr_1fr]">
            <div className="relative overflow-hidden bg-[#003d31] p-6 text-[#d1fae5] sm:p-8">
              <p className="text-[10px] tracking-[.25em]">
                <span>PHOTO TEA · ANNUAL</span>
              </p>
              <div
                aria-hidden="true"
                className="absolute -right-8 -top-8 h-48 w-48 rounded-full bg-gradient-to-br from-[#22e5bd] to-[#005744] opacity-70"
              />
              <Sparkles
                aria-hidden="true"
                className="relative mt-8 hidden h-20 w-20 sm:block"
              />
              <p className="relative mt-4 font-black text-2xl leading-tight sm:mt-24 sm:text-5xl">
                <span>
                  {zh ? "让一年的灵感，持续生长。" : "A year of ideas. Ready to create."}
                </span>
              </p>
            </div>
            <div className="min-w-0 p-5 sm:p-8">
              {offer?.mode === "preview" && (
                <p className="mb-3 rounded-md bg-amber-50 p-2 text-xs text-amber-800">
                  <span>
                    {zh
                      ? "测试账号文案预览 · 不会扣款或修改 Stripe 订阅"
                      : "Test account preview · No charge or Stripe subscription changes"}
                  </span>
                </p>
              )}
              <DialogTitle className="pr-8 text-2xl font-semibold leading-tight sm:text-3xl">
                <span>
                  {step === "offer"
                    ? zh
                      ? "继续创作，让全年更划算。"
                      : "Love creating? Make it a year."
                    : zh
                      ? "确认你的年付方案"
                      : "Review your annual switch"}
                </span>
              </DialogTitle>
              <DialogDescription className="mt-3 text-sm leading-relaxed text-[#a7c7bb]">
                <span>
                  {q &&
                    (pack
                      ? zh
                        ? "经常创作？开通年付，现有积分包继续有效。"
                        : "Create regularly? Start an annual plan. Your credit packs remain valid."
                      : zh
                        ? `相比连续月付 12 个月，每年省 ${money(q.savings)}。`
                        : `Save ${money(q.savings)} compared with 12 monthly payments.`)}
                </span>
              </DialogDescription>
              {q && (
                <>
                  <div className="my-5 rounded-2xl border border-[#24574a] bg-[#0b3025] p-4">
                    <p className="text-xs font-semibold tracking-widest">
                      <span>BASIC ANNUAL</span>
                    </p>
                    <p className="mt-2 flex flex-wrap items-baseline gap-2">
                      <strong className="text-4xl font-medium text-[#22e5bd]">
                        <span>{money(q.annualAmount / 12)}</span>
                      </strong>
                      <span className="text-xs">
                        {zh ? "/ 月，折合" : "/ month equivalent"}
                      </span>
                    </p>
                    <p className="mt-2 text-sm">
                      <span>
                        {zh
                          ? `每年实际支付 ${money(q.annualAmount)}`
                          : `${money(q.annualAmount)} billed yearly`}
                      </span>
                    </p>
                  </div>
                  <ul className="space-y-3 text-sm leading-relaxed text-[#a7c7bb]">
                    {[
                      zh
                        ? `年费支付成功后一次到账 ${q.annualCredits.toLocaleString(locale)} 积分`
                        : `${q.annualCredits.toLocaleString(locale)} credits once the annual payment succeeds`,
                      zh
                        ? "现有积分保留原有效期"
                        : "Existing credits keep their original expiry",
                      q.mode === "period_end"
                        ? zh
                          ? `今天支付 ${money(q.dueToday)}，${date(q.effectiveAt)} 开始年付`
                          : `${money(q.dueToday)} today. Starts ${date(q.effectiveAt)}`
                        : zh
                          ? `今天支付 ${money(q.dueToday)}，付款成功后年付生效`
                          : `${money(q.dueToday)} today. Annual access after successful payment`,
                    ].map((line, i) => (
                      <li key={i} className="flex gap-2">
                        <Check
                          aria-hidden="true"
                          className="mt-1 h-4 w-4 shrink-0"
                        />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                  {!pack && q?.mode !== "period_end" && (
                    <p className="mt-4 text-xs leading-relaxed text-[#a7c7bb]">
                      <span>
                        {zh
                          ? "本月已付费用不抵扣、不因本次升级自动退款。支付成功后停止按月续费；可使用已保存的银行卡扣款。"
                          : "This month’s payment is not credited or automatically refunded. Monthly renewal stops after successful payment. Your saved card may be charged."}
                      </span>
                    </p>
                  )}
                  <p className="my-4 text-xs leading-relaxed text-[#a7c7bb]">
                    <span>
                      {zh
                        ? `此后每年自动续费 ${money(q.annualAmount)}，可在订阅页面管理续费。`
                        : `Renews at ${money(q.annualAmount)}/year. Manage renewal in Billing.`}
                    </span>
                  </p>
                </>
              )}
              <p role="alert" className="mb-3 text-sm text-red-700">
                <span>{error}</span>
              </p>
              <button
                type="button"
                className={button}
                disabled={
                  busy || (step === "confirm" && offer?.mode === "preview")
                }
                onClick={step === "offer" ? review : confirm}
              >
                <span className="min-w-0 break-words">
                  {busy
                    ? zh
                      ? "处理中…"
                      : "Processing…"
                    : step === "offer"
                      ? zh
                        ? "查看年付方案"
                        : "Review annual switch"
                      : offer?.mode === "preview"
                        ? zh
                          ? "仅预览 · 不会扣款"
                          : "Preview only · No subscription change"
                        : pack
                          ? zh
                            ? "前往支付，开通年付"
                            : "Continue to annual checkout"
                          : zh
                            ? `确认支付 ${q ? money(q.dueToday) : ""}，升级年付`
                            : `Pay ${q ? money(q.dueToday) : ""} and switch to annual`}
                </span>
                <ArrowUpRight aria-hidden="true" className="h-4 w-4 shrink-0" />
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={close}
                className="mt-2 min-h-11 w-full whitespace-normal px-4 text-sm text-[#a7c7bb]"
              >
                <span>{zh ? "暂时不用" : "Maybe later"}</span>
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </Context.Provider>
  );
}
export function AnnualUpsellCard({
  placement,
}: {
  placement: "hero" | "result";
}) {
  const { offer, open } = useContext(Context);
  const locale = useLocale();
  const zh = locale.startsWith("zh");
  if (!offer || offer.quote.state === "applied") return null;
  const pending = offer.quote.state !== "quoted";
  const pack = offer.action === "create_checkout";
  if (pending && placement === "result") return null;
  const annualPrice = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: offer.quote.currency,
  }).format(offer.quote.annualAmount / 100);
  const credits = offer.quote.annualCredits.toLocaleString(locale);
  const savings = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: offer.quote.currency,
  }).format(offer.quote.savings / 100);
  return (
    <section
      data-annual-placement={placement}
      className={
        placement === "hero"
          ? "relative z-10 mx-auto mb-6 flex max-w-6xl flex-col gap-4 rounded-2xl border border-[#24574a] bg-gradient-to-r from-[#002a22] to-[#071b15] p-5 text-left text-[#ecfdf5] sm:flex-row sm:items-center sm:justify-between"
          : "relative z-10 mt-4 space-y-3 rounded-2xl border border-[#24574a] bg-[#0b3025] p-4 text-left text-[#ecfdf5]"
      }
    >
      <div className="flex min-w-0 gap-3">
        <Sparkles
          aria-hidden="true"
          className="mt-1 h-6 w-6 shrink-0 text-[#22e5bd]"
        />
        <div className="min-w-0">
          <h2 className="text-lg font-semibold leading-snug">
            <span>
              {pending
                ? zh
                  ? "你的年付变更已提交"
                  : "Your annual change is in progress"
                : pack
                  ? zh
                    ? "为持续创作，准备一整年的积分"
                    : "Keep your creative studio ready all year."
                  : placement === "hero"
                    ? zh
                      ? `继续创作，每年省 ${savings}`
                      : `Keep creating. Save ${savings} a year.`
                    : zh
                      ? "下一张图片、下一段视频，继续创作。"
                      : "Your next image or video starts here."}
            </span>
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-[#a7c7bb]">
            <span>
              {pending
                ? zh
                  ? "请在订阅页面查看生效日期和最新状态。"
                  : "Visit Billing for your start date and current status."
                : zh
                  ? `${annualPrice}/年，一次获得 ${credits} 积分。现有积分按原有效期保留。`
                  : `${annualPrice}/year. Get ${credits} credits. Existing credits keep their original expiry.`}
            </span>
          </p>
        </div>
      </div>
      <div
        className={
          placement === "hero" ? "w-full sm:w-56 sm:shrink-0" : "w-full"
        }
      >
        {pending ? (
          <a href={`/${locale}/my-subscription`} className={button}>
            <span>{zh ? "查看订阅状态" : "View Billing"}</span>
          </a>
        ) : (
          <button type="button" onClick={open} className={button}>
            <span className="min-w-0 break-words">
              {zh ? "查看年付方案" : "See annual plan"}
            </span>
            <ArrowUpRight aria-hidden="true" className="h-4 w-4 shrink-0" />
          </button>
        )}
      </div>
    </section>
  );
}
