"use client";

import { useMemo, useState } from "react";
import {
  ArrowRight,
  BadgePercent,
  CalendarClock,
  Check,
  CircleDollarSign,
  Coins,
  CreditCard,
  Gift,
  Loader2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import { Link, useRouter } from "@/i18n/routing";
import type { SubscriptionCopy } from "@/i18n/subscription";
import type {
  CancellationReason,
  SubscriptionSummary,
} from "@/types/subscription";

type DialogStep = "reason" | "offer" | "confirm";

function interpolate(
  template: string,
  values: Record<string, string | number>,
) {
  return Object.entries(values).reduce(
    (message, [key, value]) =>
      message.replaceAll(`{${key}}`, String(value)),
    template,
  );
}

function formatDate(value: string | null, locale: string) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(date);
}

function formatAmount(
  amount: number,
  currency: string,
  locale: string,
) {
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency: currency.toUpperCase(),
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(amount / 100);
  } catch {
    return `${currency.toUpperCase()} ${(amount / 100).toFixed(2)}`;
  }
}

function statusLabel(copy: SubscriptionCopy, status: string) {
  if (status === "active" || status === "approved") return copy.status.active;
  if (status === "trialing") return copy.status.trialing;
  if (status === "past_due" || status === "unpaid") {
    return copy.status.past_due;
  }
  if (status === "suspended") return copy.status.suspended;
  if (status === "pending_cancel") return copy.status.pending_cancel;
  if (status === "cancelled" || status === "canceled") {
    return copy.status.cancelled;
  }
  return copy.status.unknown;
}

function intervalLabel(copy: SubscriptionCopy, interval: string) {
  if (interval === "month") return copy.interval.month;
  if (interval === "year") return copy.interval.year;
  if (interval === "week") return copy.interval.week;
  return interval;
}

export default function SubscriptionManager({
  subscription,
  copy,
  locale,
}: {
  subscription: SubscriptionSummary | null;
  copy: SubscriptionCopy;
  locale: string;
}) {
  const router = useRouter();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [step, setStep] = useState<DialogStep>("reason");
  const [reason, setReason] = useState<CancellationReason>();
  const [pendingAction, setPendingAction] = useState<"retain" | "cancel">();

  const periodEnd = formatDate(subscription?.currentPeriodEnd || null, locale);
  const isDiscountOffer =
    subscription?.retentionOfferType === "next_renewal_discount";
  const reasonOptions = useMemo(
    () => [
      {
        value: "too_expensive" as const,
        label: copy.dialog.reason_too_expensive,
        icon: CircleDollarSign,
      },
      {
        value: "unused" as const,
        label: copy.dialog.reason_unused,
        icon: CalendarClock,
      },
      {
        value: "missing_features" as const,
        label: copy.dialog.reason_missing_features,
        icon: Sparkles,
      },
      {
        value: "technical_issues" as const,
        label: copy.dialog.reason_technical_issues,
        icon: ShieldCheck,
      },
      {
        value: "other" as const,
        label: copy.dialog.reason_other,
        icon: CreditCard,
      },
    ],
    [copy],
  );

  function resetDialog() {
    setStep("reason");
    setReason(undefined);
    setPendingAction(undefined);
  }

  function handleDialogChange(open: boolean) {
    setDialogOpen(open);
    if (!open) resetDialog();
  }

  async function postAction(action: "retain" | "cancel") {
    if (!subscription || !reason || pendingAction) return;
    setPendingAction(action);

    try {
      const response = await fetch(`/api/subscription/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subscriptionId: subscription.subscriptionId,
          reason,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result?.ok) {
        throw new Error(result?.error || copy.dialog.generic_error);
      }

      toast.success(
        action === "retain"
          ? isDiscountOffer
            ? copy.dialog.discount_retain_success
            : copy.dialog.retain_success
          : copy.dialog.cancel_success,
      );
      handleDialogChange(false);
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : copy.dialog.generic_error,
      );
    } finally {
      setPendingAction(undefined);
    }
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      <section className="relative overflow-hidden rounded-3xl border bg-[radial-gradient(circle_at_top_right,hsl(var(--primary)/0.16),transparent_42%),linear-gradient(135deg,hsl(var(--card)),hsl(var(--muted)/0.45))] px-5 py-7 sm:px-8 sm:py-9">
        <div className="absolute -right-16 -top-20 h-48 w-48 rounded-full border border-primary/15" />
        <div className="absolute -right-5 -top-8 h-28 w-28 rounded-full border border-primary/20" />
        <div className="relative max-w-2xl">
          <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-xs font-semibold tracking-[0.16em] text-primary">
            <ShieldCheck className="size-3.5" aria-hidden="true" />
            <span>{copy.eyebrow}</span>
          </div>
          <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-4xl">
            {copy.title}
          </h1>
          <p className="mt-3 max-w-xl text-pretty text-sm leading-6 text-muted-foreground sm:text-base">
            {copy.description}
          </p>
        </div>
      </section>

      {!subscription ? (
        <Card className="overflow-hidden border-dashed shadow-none">
          <CardContent className="flex flex-col items-start gap-5 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
            <div className="flex items-start gap-4">
              <div className="rounded-2xl bg-muted p-3 text-muted-foreground">
                <CreditCard className="size-6" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-lg font-semibold">
                  {copy.no_subscription_title}
                </h2>
                <p className="mt-1 max-w-xl text-sm leading-6 text-muted-foreground">
                  {copy.no_subscription_description}
                </p>
              </div>
            </div>
            <Button asChild className="min-h-11 w-full sm:w-auto">
              <Link
                href={"/pricing" as Parameters<typeof Link>[0]["href"]}
              >
                <span>{copy.view_plans}</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card className="overflow-hidden shadow-[0_18px_60px_-36px_hsl(var(--foreground)/0.35)]">
          <CardHeader className="border-b bg-muted/25 p-5 sm:p-7">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
                  {copy.active_plan}
                </p>
                <CardTitle className="mt-2 text-2xl sm:text-3xl">
                  {subscription.planName}
                </CardTitle>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
                      subscription.cancelAtPeriodEnd
                        ? "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300"
                        : "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
                    )}
                  >
                    <span className="size-1.5 rounded-full bg-current" />
                    <span>{statusLabel(copy, subscription.status)}</span>
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {formatAmount(
                      subscription.amount,
                      subscription.currency,
                      locale,
                    )}
                    <span aria-hidden="true"> / </span>
                    <span>{intervalLabel(copy, subscription.interval)}</span>
                  </span>
                </div>
              </div>
              <div className="flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/20">
                <Sparkles className="size-6" aria-hidden="true" />
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-5 sm:p-7">
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border bg-background p-4">
                <CalendarClock
                  className="mb-4 size-5 text-primary"
                  aria-hidden="true"
                />
                <p className="text-xs font-medium text-muted-foreground">
                  {subscription.cancelAtPeriodEnd
                    ? copy.available_until
                    : copy.renews_on}
                </p>
                <p className="mt-1 font-semibold tabular-nums">{periodEnd}</p>
              </div>
              <div className="rounded-2xl border bg-background p-4">
                <Coins className="mb-4 size-5 text-primary" aria-hidden="true" />
                <p className="text-xs font-medium text-muted-foreground">
                  {copy.credits_per_cycle}
                </p>
                <p className="mt-1 font-semibold tabular-nums">
                  {new Intl.NumberFormat(locale).format(
                    subscription.creditsPerCycle,
                  )}
                </p>
              </div>
              <div className="rounded-2xl border bg-background p-4">
                <CreditCard
                  className="mb-4 size-5 text-primary"
                  aria-hidden="true"
                />
                <p className="text-xs font-medium text-muted-foreground">
                  {copy.payment_provider}
                </p>
                <p className="mt-1 font-semibold capitalize">
                  {subscription.provider}
                </p>
              </div>
            </div>

            {subscription.retentionOfferClaimed && isDiscountOffer && (
              <div className="mt-5 rounded-2xl border border-emerald-500/25 bg-emerald-500/8 p-4 sm:p-5">
                <div className="flex gap-3">
                  <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    <BadgePercent className="size-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="font-semibold">
                      {copy.discount_applied_title}
                    </h2>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      {copy.discount_applied_description}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {subscription.cancelAtPeriodEnd ? (
              <div className="mt-5 rounded-2xl border border-amber-500/25 bg-amber-500/8 p-4 sm:p-5">
                <div className="flex gap-3">
                  <div className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                    <Check className="size-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="font-semibold">
                      {copy.cancel_scheduled_title}
                    </h2>
                    <p className="mt-1 text-sm leading-6 text-muted-foreground">
                      {interpolate(copy.cancel_scheduled_description, {
                        date: periodEnd,
                      })}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-6 flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs leading-5 text-muted-foreground">
                  {interpolate(copy.billing_note, {
                    provider:
                      subscription.provider === "stripe"
                        ? "Stripe"
                        : subscription.provider === "whop"
                          ? "Whop"
                          : subscription.provider === "waffo"
                            ? "Waffo"
                            : subscription.provider === "anyway"
                              ? "Anyway"
                              : "PayPal",
                  })}
                </p>
                {subscription.canCancel && (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 w-full border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive sm:w-auto"
                    onClick={() => setDialogOpen(true)}
                  >
                    <span>{copy.cancel_subscription}</span>
                  </Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {subscription && (
        <Dialog open={dialogOpen} onOpenChange={handleDialogChange}>
          <DialogContent className="max-h-[90dvh] w-[calc(100%-2rem)] overflow-y-auto rounded-2xl p-0 sm:max-w-xl">
            {step === "reason" && (
              <div className="p-5 sm:p-7">
                <DialogHeader className="pr-7 text-left">
                  <DialogTitle className="text-xl sm:text-2xl">
                    {copy.dialog.step_reason_title}
                  </DialogTitle>
                  <DialogDescription className="leading-6">
                    {copy.dialog.step_reason_description}
                  </DialogDescription>
                </DialogHeader>

                <RadioGroup
                  className="mt-6 gap-2.5"
                  value={reason}
                  onValueChange={(value) =>
                    setReason(value as CancellationReason)
                  }
                  aria-label={copy.dialog.step_reason_title}
                >
                  {reasonOptions.map((option) => {
                    const ReasonIcon = option.icon;
                    const selected = reason === option.value;
                    return (
                      <label
                        key={option.value}
                        className={cn(
                          "flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-3 transition-colors",
                          selected
                            ? "border-primary bg-primary/8"
                            : "hover:border-primary/35 hover:bg-muted/45",
                        )}
                      >
                        <span
                          className={cn(
                            "flex size-8 shrink-0 items-center justify-center rounded-lg",
                            selected
                              ? "bg-primary text-primary-foreground"
                              : "bg-muted text-muted-foreground",
                          )}
                        >
                          <ReasonIcon className="size-4" aria-hidden="true" />
                        </span>
                        <span className="flex-1 text-sm font-medium leading-5">
                          {option.label}
                        </span>
                        <RadioGroupItem value={option.value} />
                      </label>
                    );
                  })}
                </RadioGroup>

                <DialogFooter className="mt-6 gap-2 sm:space-x-0">
                  <Button
                    type="button"
                    className="min-h-11 w-full sm:w-auto"
                    disabled={!reason}
                    onClick={() =>
                      setStep(
                        subscription.retentionOfferClaimed
                          ? "confirm"
                          : "offer",
                      )
                    }
                  >
                    <span>{copy.dialog.continue}</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                </DialogFooter>
              </div>
            )}

            {step === "offer" && (
              <div className="overflow-hidden rounded-2xl">
                <div className="bg-[radial-gradient(circle_at_top_right,hsl(var(--primary)/0.3),transparent_45%),linear-gradient(145deg,hsl(var(--primary)/0.14),hsl(var(--muted)/0.45))] p-5 sm:p-8">
                  <div className="flex size-12 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg shadow-primary/25">
                    {isDiscountOffer ? (
                      <BadgePercent className="size-6" aria-hidden="true" />
                    ) : (
                      <Gift className="size-6" aria-hidden="true" />
                    )}
                  </div>
                  <p className="mt-7 text-xs font-semibold tracking-[0.16em] text-primary">
                    {isDiscountOffer
                      ? copy.dialog.discount_offer_kicker
                      : copy.dialog.offer_kicker}
                  </p>
                  <DialogHeader className="mt-2 pr-7 text-left">
                    <DialogTitle className="text-2xl leading-tight sm:text-3xl">
                      {isDiscountOffer
                        ? interpolate(copy.dialog.discount_offer_title, {
                            percent: subscription.retentionOfferValue,
                          })
                        : interpolate(copy.dialog.offer_title, {
                            credits: subscription.retentionOfferValue,
                          })}
                    </DialogTitle>
                    <DialogDescription className="mt-2 leading-6">
                      {isDiscountOffer
                        ? copy.dialog.discount_offer_description
                        : copy.dialog.offer_description}
                    </DialogDescription>
                  </DialogHeader>
                </div>
                <div className="space-y-3 p-5 sm:p-7">
                  <Button
                    type="button"
                    className="min-h-12 w-full whitespace-normal px-4 py-3 leading-5"
                    disabled={Boolean(pendingAction)}
                    onClick={() => postAction("retain")}
                  >
                    {pendingAction === "retain" ? (
                      <Loader2
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      isDiscountOffer ? (
                        <BadgePercent className="size-4" aria-hidden="true" />
                      ) : (
                        <Gift className="size-4" aria-hidden="true" />
                      )
                    )}
                    <span>
                      {pendingAction === "retain"
                        ? copy.dialog.working
                        : isDiscountOffer
                          ? interpolate(copy.dialog.discount_claim_offer, {
                              percent: subscription.retentionOfferValue,
                            })
                          : interpolate(copy.dialog.claim_offer, {
                              credits: subscription.retentionOfferValue,
                            })}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-11 w-full whitespace-normal text-muted-foreground"
                    disabled={Boolean(pendingAction)}
                    onClick={() => setStep("confirm")}
                  >
                    <span>{copy.dialog.continue_cancellation}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-11 w-full"
                    disabled={Boolean(pendingAction)}
                    onClick={() => setStep("reason")}
                  >
                    <span>{copy.dialog.back}</span>
                  </Button>
                </div>
              </div>
            )}

            {step === "confirm" && (
              <div className="p-5 sm:p-7">
                <DialogHeader className="pr-7 text-left">
                  <DialogTitle className="text-xl sm:text-2xl">
                    {copy.dialog.confirm_title}
                  </DialogTitle>
                  <DialogDescription className="leading-6">
                    {interpolate(
                      subscription.provider === "paypal"
                        ? copy.dialog.confirm_paypal_description
                        : copy.dialog.confirm_description,
                      { date: periodEnd },
                    )}
                  </DialogDescription>
                </DialogHeader>

                <div className="mt-6 rounded-2xl border bg-muted/35 p-4">
                  <div className="flex items-center justify-between gap-4 text-sm">
                    <span className="text-muted-foreground">
                      {copy.available_until}
                    </span>
                    <span className="font-semibold tabular-nums">
                      {periodEnd}
                    </span>
                  </div>
                </div>

                <DialogFooter className="mt-6 gap-2 sm:space-x-0">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 w-full sm:w-auto"
                    disabled={Boolean(pendingAction)}
                    onClick={() => handleDialogChange(false)}
                  >
                    <span>{copy.dialog.keep_subscription}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    className="min-h-11 w-full sm:w-auto"
                    disabled={Boolean(pendingAction)}
                    onClick={() => postAction("cancel")}
                  >
                    {pendingAction === "cancel" && (
                      <Loader2
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                    )}
                    <span>
                      {pendingAction === "cancel"
                        ? copy.dialog.working
                        : copy.dialog.confirm_cancel}
                    </span>
                  </Button>
                </DialogFooter>
              </div>
            )}
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
