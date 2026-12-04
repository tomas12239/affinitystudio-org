"use client";

import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Check,
  Download,
  Gem,
  ImageIcon,
  Sparkles,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { getPaymentProduct } from "@/lib/payment/catalog";

const SHOWCASE_IMAGES = [
  {
    src: "/imgs/studio-samples/13-blue-glass-beauty.jpg",
    className: "row-span-2",
    sizes: "(min-width: 1024px) 19vw, 50vw",
  },
  {
    src: "/imgs/studio-editorial/16-red-studio-portrait.jpg",
    className: "",
    sizes: "(min-width: 1024px) 19vw, 50vw",
  },
  {
    src: "/imgs/studio-samples/14-vintage-car.jpg",
    className: "",
    sizes: "(min-width: 1024px) 19vw, 50vw",
  },
] as const;

const BENEFITS = [
  { key: "benefit_discount", icon: Sparkles },
  { key: "benefit_models", icon: ImageIcon },
  { key: "benefit_downloads", icon: Download },
  { key: "benefit_credits", icon: Gem },
] as const;

const OFFER_DURATION_SECONDS = 30 * 60;
const OFFER_DEADLINE_KEY = "affinitystudio_login_upgrade_offer_deadline";

export default function LoginUpgradeOfferModal({
  open,
  onOpenChange,
  onUpgrade,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpgrade: () => void;
}) {
  const locale = useLocale();
  const t = useTranslations("login_upgrade_offer");
  const [remainingSeconds, setRemainingSeconds] = useState(
    OFFER_DURATION_SECONDS,
  );
  const starterAnnual = getPaymentProduct("starter_yearly");
  const startingPrice = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: starterAnnual?.currency.toUpperCase() || "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format((starterAnnual?.amount || 0) / 12 / 100);
  const timerMinutes = Math.floor(remainingSeconds / 60)
    .toString()
    .padStart(2, "0");
  const timerSeconds = (remainingSeconds % 60).toString().padStart(2, "0");

  useEffect(() => {
    if (!open) return;

    const now = Date.now();
    let deadline = now + OFFER_DURATION_SECONDS * 1000;

    try {
      const savedDeadline = Number(localStorage.getItem(OFFER_DEADLINE_KEY));
      if (Number.isFinite(savedDeadline) && savedDeadline > now) {
        deadline = savedDeadline;
      } else {
        localStorage.setItem(OFFER_DEADLINE_KEY, String(deadline));
      }
    } catch {
      // The countdown can still run for this session if storage is unavailable.
    }

    const updateCountdown = () => {
      setRemainingSeconds(
        Math.max(0, Math.ceil((deadline - Date.now()) / 1000)),
      );
    };

    updateCountdown();
    const intervalId = window.setInterval(() => {
      const nextValue = Math.max(
        0,
        Math.ceil((deadline - Date.now()) / 1000),
      );
      setRemainingSeconds(nextValue);
      if (nextValue === 0) window.clearInterval(intervalId);
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        overlayClassName="z-[1100] bg-[#020405]/90 backdrop-blur-md"
        className="z-[1100] bottom-0 top-auto flex h-[96svh] max-h-[96svh] w-full max-w-none translate-y-0 gap-0 overflow-hidden rounded-b-none rounded-t-[28px] border border-b-0 border-white/10 bg-[#11151b] p-0 text-white shadow-[0_30px_120px_rgba(0,0,0,0.82)] sm:bottom-auto sm:top-1/2 sm:h-[min(780px,94vh)] sm:max-h-[94vh] sm:w-[calc(100vw-32px)] sm:max-w-[1160px] sm:-translate-y-1/2 sm:rounded-[30px] sm:border-b lg:[&>button]:right-6 lg:[&>button]:top-6 [&>button]:right-4 [&>button]:top-4 [&>button]:z-40 [&>button]:grid [&>button]:h-11 [&>button]:w-11 [&>button]:place-items-center [&>button]:rounded-full [&>button]:bg-black/35 [&>button]:text-white [&>button]:opacity-100 [&>button]:backdrop-blur-md [@media(max-height:720px)]:h-[100svh] [@media(max-height:720px)]:max-h-[100svh] [@media(max-height:720px)]:rounded-t-none"
      >
        <div className="flex h-full min-h-0 w-full flex-col lg:grid lg:grid-cols-[0.88fr_1.12fr]">
          <div className="relative h-[clamp(118px,18svh,160px)] shrink-0 overflow-hidden bg-[#080a0d] lg:h-full [@media(max-height:720px)]:h-[104px]">
            <div className="grid h-full grid-cols-2 grid-rows-2 gap-1.5 p-1.5 lg:gap-2 lg:p-2">
              {SHOWCASE_IMAGES.map((image) => (
                <div
                  className={`relative overflow-hidden rounded-xl bg-white/5 lg:rounded-2xl ${image.className}`}
                  key={image.src}
                >
                  <Image
                    alt=""
                    aria-hidden="true"
                    className="object-cover"
                    fill
                    priority
                    sizes={image.sizes}
                    src={image.src}
                  />
                </div>
              ))}
            </div>
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#11151b] via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:via-transparent lg:to-[#11151b]/45" />
            <div className="absolute bottom-3 left-3 flex items-center gap-2 rounded-full border border-white/15 bg-black/45 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-white/80 backdrop-blur-md lg:bottom-5 lg:left-5">
              <Sparkles aria-hidden="true" className="h-3.5 w-3.5 text-cyan-300" />
              <span>{t("gallery_label")}</span>
            </div>
          </div>

          <div className="flex min-h-0 flex-1 flex-col bg-[radial-gradient(circle_at_80%_0%,rgba(23,184,224,0.09),transparent_34%)]">
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 pt-5 sm:px-8 sm:pt-8 lg:px-11 lg:pb-7 lg:pt-12">
              <DialogHeader className="space-y-3 pr-11 text-left">
                <div className="w-fit rounded-full border border-cyan-300/15 bg-cyan-300/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.16em] text-cyan-300 sm:text-[11px]">
                  <span>{t("badge")}</span>
                </div>
                <DialogTitle className="max-w-[640px] text-[clamp(1.75rem,5.6vw,2.6rem)] font-black leading-[1.02] tracking-[-0.04em] text-white lg:text-[3.25rem]">
                  <span>{t("title")}</span>{" "}
                  <span className="text-cyan-300">{t("title_accent")}</span>
                </DialogTitle>
                <DialogDescription className="max-w-[620px] text-sm font-medium leading-6 text-zinc-400 sm:text-[15px]">
                  <span>{t("subtitle")}</span>
                </DialogDescription>
              </DialogHeader>

              <div className="flex flex-col">
                <div className="order-2 mt-4 grid gap-2.5 lg:order-1 lg:mt-7">
                  {BENEFITS.map(({ key, icon: Icon }) => (
                    <div className="flex items-start gap-3" key={key}>
                      <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-cyan-300/15 text-cyan-300">
                        <Check aria-hidden="true" className="h-3.5 w-3.5" />
                      </span>
                      <div className="flex min-w-0 items-start gap-2">
                        <Icon aria-hidden="true" className="mt-0.5 hidden h-4 w-4 shrink-0 text-zinc-500 sm:block" />
                        <span className="text-[13px] font-semibold leading-5 text-zinc-200 sm:text-sm">
                          {t(key)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="order-1 mt-5 rounded-[20px] border border-cyan-300/20 bg-gradient-to-br from-cyan-300/[0.09] to-black/20 p-4 shadow-[0_12px_34px_rgba(0,0,0,0.2)] lg:order-2 lg:mt-7 lg:border-white/10 lg:bg-black/20 lg:p-5 lg:shadow-none">
                  <div className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                      <span className="inline-flex rounded-md bg-fuchsia-500 px-2 py-1 text-[9px] font-black uppercase tracking-[0.12em] text-white">
                        {t("discount_badge")}
                      </span>
                      <div className="mt-2 flex flex-wrap items-baseline gap-x-2">
                        <span className="text-[10px] font-black uppercase tracking-[0.15em] text-zinc-500">
                          {t("starting_from")}
                        </span>
                        <strong className="text-4xl font-black tracking-[-0.04em] text-white lg:text-3xl" translate="no">
                          {startingPrice}
                        </strong>
                        <span className="text-xs font-bold text-zinc-400">
                          {t("per_month")}
                        </span>
                      </div>
                      <span className="mt-1 block text-[11px] font-medium text-zinc-400 lg:text-zinc-500">
                        {t("billed_annually")}
                      </span>
                    </div>
                    <div className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-right lg:bg-white/[0.045]">
                      <span className="block text-[9px] font-bold uppercase tracking-[0.12em] text-zinc-500">
                        {t("offer_ends_in")}
                      </span>
                      <strong
                        aria-label={`${timerMinutes}:${timerSeconds}`}
                        className="mt-1 flex items-center justify-end gap-1 text-lg font-black tabular-nums text-cyan-300"
                        translate="no"
                      >
                        <span>{timerMinutes}</span>
                        <span aria-hidden="true" className="animate-pulse">:</span>
                        <span>{timerSeconds}</span>
                      </strong>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <footer className="shrink-0 border-t border-white/10 bg-[#11151b]/95 px-5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-16px_44px_rgba(0,0,0,0.42)] backdrop-blur-xl sm:px-8 sm:pb-6 sm:pt-4 lg:px-11">
              <Button
                type="button"
                onClick={onUpgrade}
                className="min-h-[54px] w-full whitespace-normal rounded-xl bg-emerald-400 px-4 text-sm font-black text-emerald-950 shadow-[0_12px_32px_rgba(52,211,153,0.24)] hover:bg-emerald-300"
              >
                <span>{t("cta")}</span>
                <ArrowRight aria-hidden="true" className="h-4 w-4" />
              </Button>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="mt-1.5 min-h-9 w-full text-xs font-bold text-zinc-500 transition hover:text-zinc-200"
              >
                <span>{t("later")}</span>
              </button>
            </footer>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
