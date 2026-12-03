"use client";
import { useEffect, useState } from "react";
import { useRouter } from "@/i18n/routing";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

type Quote = {
  mode?: string;
  paymentUrl?: string | null;
  id: string;
  state: string;
  effectiveAt: string;
  expiresAt: string;
  dueToday: number;
  annualAmount: number;
  monthlyAmount: number;
  annualCredits: number;
  savings: number;
  currency: string;
};
const errors: Record<string, string> = {
  NOT_ELIGIBLE: "This subscription is not eligible for an annual switch yet.",
  QUOTE_EXPIRED: "Your plan or quote changed. Please refresh and review again.",
  CHANGE_IN_PROGRESS:
    "A billing change is already in progress. Please refresh shortly.",
  SWITCH_ALREADY_STARTED:
    "Your annual billing has started. Please refresh Billing or contact support.",
  FEATURE_DISABLED: "Annual switching is not available right now.",
};
export default function AnnualSwitch({
  subscriptionId,
  locale,
  monthly,
}: {
  subscriptionId: string;
  locale: string;
  monthly: boolean;
}) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(false);
  const [change, setChange] = useState<Quote | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const zh = locale.startsWith("zh");
  async function refresh() {
    const res = await fetch(
      `/api/subscription/annual?subscriptionId=${encodeURIComponent(subscriptionId)}`,
      { cache: "no-store" },
    );
    if (!res.ok)
      throw new Error("Unable to load billing status. Please try again.");
    const body = await res.json();
    setEnabled(body.enabled);
    setChange(body.change);
  }
  useEffect(() => {
    refresh().catch(() => {});
  }, [subscriptionId]);
  async function act(action: string, id?: string) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/subscription/annual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, subscriptionId, changeId: id }),
      });
      const body = await res.json();
      if (!res.ok)
        throw new Error(
          errors[body.error] ||
            (zh
              ? "暂时无法完成操作，请刷新账单页面查看状态。"
              : "Unable to complete the request. Refresh Billing to check its status."),
        );
      if (action === "preview") setQuote(body);
      else {
        setQuote(null);
        if (body.paymentUrl) {
          window.location.assign(body.paymentUrl);
          return;
        }
        await refresh();
        window.dispatchEvent(new Event("annual-billing-updated"));
        router.refresh();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again.");
      await refresh().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  const pending =
    change && !["cancelled", "expired", "applied"].includes(change.state);
  const awaitingPayment = Boolean(
    change &&
    change.state === "scheduled" &&
    Date.parse(change.effectiveAt) <= Date.now(),
  );
  const money = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency: "USD",
    }).format(value / 100);
  const date = (value: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
      new Date(value),
    );
  if (!pending && (!enabled || !monthly)) return null;
  return (
    <section className="space-y-3 rounded-2xl border border-primary/25 bg-primary/5 p-5">
      <h2 className="font-semibold">
        {zh
          ? "切换年付，节省全年费用"
          : "Keep creating. Save with annual billing."}
      </h2>
      {pending ? (
        <>
          <p className="text-sm">
            {change.state === "scheduled" && !awaitingPayment
              ? zh
                ? `已预约于 ${date(change.effectiveAt)} 切换年付，届时支付 ${money(change.annualAmount)}。今天无需付款。`
                : `Your annual switch is scheduled for ${date(change.effectiveAt)}. ${money(change.annualAmount)} will be charged then. Nothing to pay today.`
              : zh
                ? "账单变更正在处理中。请刷新查看最新状态；如一直未更新，请联系支持。"
                : "Your billing change is processing. Refresh for the latest status, or contact support if it remains pending."}
          </p>
          {change.state === "scheduled" && !awaitingPayment && (
            <Button
              className="h-auto min-h-[52px] whitespace-normal"
              variant="outline"
              disabled={busy}
              onClick={() => act("cancel", change.id)}
            >
              <span>{zh ? "撤销年付预约" : "Keep monthly billing"}</span>
            </Button>
          )}
          {change.paymentUrl && (
            <a
              className="block min-h-[52px] rounded-lg bg-primary p-3 text-center text-primary-foreground"
              href={change.paymentUrl}
            >
              <span>
                {zh
                  ? "继续付款或验证银行卡"
                  : "Continue payment or verify your card"}
              </span>
            </a>
          )}
          {change.state === "awaiting_payment" && (
            <Button
              className="h-auto min-h-[52px] whitespace-normal"
              variant="outline"
              disabled={busy}
              onClick={() => act("cancel", change.id)}
            >
              <span>
                {zh ? "取消本次升级，保留月付" : "Cancel upgrade, keep monthly"}
              </span>
            </Button>
          )}
          <Button
            className="h-auto min-h-[52px] whitespace-normal"
            variant="ghost"
            disabled={busy}
            onClick={() => refresh().catch(() => setError("Please try again."))}
          >
            <span>{zh ? "刷新状态" : "Refresh status"}</span>
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm">
            {zh
              ? "立即升级年付，保留现有积分的原有效期。先查看费用，确认后才付款。"
              : "Switch to annual now. Existing credits keep their expiry. Review the charge before confirming."}
          </p>
          <Button className="h-auto min-h-[52px] whitespace-normal" disabled={busy} onClick={() => act("preview")}>
            <span>
              {busy
                ? zh
                  ? "加载中…"
                  : "Loading…"
                : zh
                  ? "查看年付方案"
                  : "Review annual savings"}
            </span>
          </Button>
        </>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Dialog
        open={Boolean(quote)}
        onOpenChange={(open) => {
          if (!open && !busy) setQuote(null);
        }}
      >
        <DialogContent className="w-[calc(100%-24px)] max-h-[calc(100dvh-32px)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {zh ? "确认切换年付" : "Switch to annual billing"}
            </DialogTitle>
            <DialogDescription>
              {quote &&
                (zh
                  ? `每年省 ${money(quote.savings)}，与连续月付 12 个月相比。`
                  : `Save ${money(quote.savings)} compared with 12 monthly payments.`)}
            </DialogDescription>
          </DialogHeader>
          {quote && (
            <div className="space-y-3 text-sm">
              <p>
                {zh ? "当前套餐：" : "Current plan: "}
                {money(quote.monthlyAmount)} / {zh ? "月" : "month"}
              </p>
              <p>
                {zh ? "年付价格：" : "Annual price: "}
                {money(quote.annualAmount)} / {zh ? "年" : "year"} (
                {money(quote.annualAmount / 12)} /{" "}
                {zh ? "月，按年付款" : "month, billed annually"})
              </p>
              <p>
                {zh ? "今天支付：" : "Due today: "}
                {money(quote.dueToday)}
              </p>
              <p>
                {zh ? "生效及扣款日期：" : "Starts and charges on: "}
                {quote.mode === "period_end"
                  ? date(quote.effectiveAt)
                  : zh
                    ? "支付成功后生效，以账单周期为准"
                    : "After successful payment; dates follow your invoice"}
              </p>
              <p>
                {zh
                  ? `年费付款成功后一次发放 ${quote.annualCredits.toLocaleString()} 积分。现有积分保留原有效期。`
                  : `Receive ${quote.annualCredits.toLocaleString()} credits once the annual payment succeeds. Existing credits keep their original expiry.`}
              </p>
              {quote.mode !== "period_end" && (
                <p>
                  <span>
                    {zh
                      ? "本月已付费用不抵扣、不因本次升级自动退款。支付成功后停止月付续费，可使用已保存银行卡扣款。"
                      : "This month’s payment is not credited or automatically refunded. Monthly renewal stops after payment. Your saved card may be charged."}
                  </span>
                </p>
              )}
              <p>
                {zh
                  ? `此后每年自动续费 ${money(quote.annualAmount)}，可在账单页面管理续费。`
                  : `Renews every year at ${money(quote.annualAmount)}. Manage renewal in Billing.`}
              </p>
              {error && (
                <p role="alert" className="text-destructive">
                  {error}
                </p>
              )}
            </div>
          )}
          <DialogFooter>
            <Button
              className="h-auto min-h-[52px] whitespace-normal"
              variant="outline"
              disabled={busy}
              onClick={() => setQuote(null)}
            >
              <span>{zh ? "暂不切换" : "Not now"}</span>
            </Button>
            <Button
              className="h-auto min-h-[52px] whitespace-normal"
              disabled={busy || !quote}
              onClick={() => act("confirm", quote!.id)}
            >
              <span>
                {busy
                  ? zh
                    ? "处理中…"
                    : "Processing…"
                  : zh
                    ? `确认支付 ${money(quote?.dueToday || 0)}，升级年付`
                    : `Pay ${money(quote?.dueToday || 0)} and switch to annual`}
              </span>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
