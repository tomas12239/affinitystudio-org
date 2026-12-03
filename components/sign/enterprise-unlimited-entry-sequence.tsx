"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "next/navigation";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  ArrowRight,
  Check,
  Infinity,
  Sparkles,
  X,
} from "lucide-react";

import AnonymousOnboardingSequence from "@/components/sign/anonymous-onboarding-sequence";
import NewUserGiftModal from "@/components/sign/new-user-gift-modal";
import { trackAnalyticsEvent } from "@/lib/analytics";

const PRICING_PATH_PATTERN = /(?:^|\/)pricing\/?$/;

export default function EnterpriseUnlimitedEntrySequence() {
  const t = useTranslations("enterprise_unlimited_announcement");
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const isPricingPage = PRICING_PATH_PATTERN.test(pathname);
  const [open, setOpen] = useState(() => !isPricingPage);

  useEffect(() => {
    if (isPricingPage) {
      setOpen(false);
      return;
    }

    if (!open) return;

    trackAnalyticsEvent("promotion_viewed", {
      source: "enterprise_unlimited_entry_modal",
      promotion: "enterprise_unlimited_images",
    });
  }, [isPricingPage, open]);

  const closeAnnouncement = () => {
    setOpen(false);
    trackAnalyticsEvent("promotion_dismissed", {
      source: "enterprise_unlimited_entry_modal",
      promotion: "enterprise_unlimited_images",
    });
  };

  const viewPlans = () => {
    setOpen(false);
    trackAnalyticsEvent("promotion_clicked", {
      action: "open_pricing",
      source: "enterprise_unlimited_entry_modal",
      promotion: "enterprise_unlimited_images",
    });
    router.push(locale === "en" ? "/pricing" : `/${locale}/pricing`);
  };

  // Pricing is already the conversion destination. Do not cover its plan
  // controls with another promotion or start the follow-up onboarding modals.
  if (isPricingPage) return null;

  return (
    <>
      <DialogPrimitive.Root
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) closeAnnouncement();
        }}
      >
        <DialogPrimitive.Portal>
          <DialogPrimitive.Overlay className="fixed inset-0 z-[90] bg-[#07130f]/80 backdrop-blur-[7px] data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
          <DialogPrimitive.Content data-entry-campaign="true" className="fixed left-1/2 top-1/2 z-[91] max-h-[calc(100svh-24px)] w-[calc(100vw-24px)] max-w-[760px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[26px] border border-emerald-300/25 bg-[radial-gradient(circle_at_105%_-5%,rgba(27,207,166,0.22),transparent_37%),linear-gradient(150deg,#003d31_0%,#002a22_42%,#001b16_100%)] p-0 text-white shadow-[0_34px_120px_rgba(0,0,0,0.72),inset_0_1px_0_rgba(255,255,255,0.07)] outline-none data-[state=closed]:animate-out data-[state=open]:animate-in data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 sm:w-[calc(100vw-40px)] sm:rounded-[30px]">
            <div className="pointer-events-none absolute right-[-72px] top-[-78px] size-56 rounded-full border border-emerald-200/10" aria-hidden="true" />
            <div className="pointer-events-none absolute right-[-18px] top-[-38px] size-36 rounded-full border border-emerald-200/10" aria-hidden="true" />

            <DialogPrimitive.Close asChild>
              <button
                aria-label={t("close")}
                className="absolute right-4 top-4 z-10 grid size-11 place-items-center rounded-full border border-emerald-100/15 bg-[#00271f]/80 text-emerald-50 transition hover:border-emerald-200/35 hover:bg-[#004536] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200 sm:right-6 sm:top-6"
                type="button"
              >
                <X className="size-5" aria-hidden="true" />
                <span className="sr-only">{t("close")}</span>
              </button>
            </DialogPrimitive.Close>

            <div className="relative px-5 pb-6 pt-7 sm:px-9 sm:pb-8 sm:pt-8">
              <div className="flex items-center gap-3 pr-14 text-[10px] font-black uppercase tracking-[0.22em] text-[#22e5bd] sm:text-xs">
                <span className="h-px w-8 shrink-0 bg-[#22e5bd] sm:w-11" aria-hidden="true" />
                <span>{t("eyebrow")}</span>
              </div>

              <div className="mt-6 grid gap-7 sm:grid-cols-[minmax(0,.92fr)_minmax(17rem,1.08fr)] sm:items-start sm:gap-10">
                <div>
                  <DialogPrimitive.Title className="text-[clamp(2.35rem,10vw,3.25rem)] font-black leading-[0.93] tracking-[-0.06em] text-white">
                    <span className="block">{t("title_line_one")}</span>
                    <span className="block">{t("title_line_two")}</span>
                    <span className="mt-2 block text-[#22e5bd] sm:mt-3">
                      {t("title_unlimited")}
                    </span>
                  </DialogPrimitive.Title>
                  <div className="mt-5 hidden size-16 place-items-center rounded-[20px] border border-[#22e5bd]/25 bg-[#22e5bd]/[0.07] text-[#22e5bd] sm:grid">
                    <Infinity className="size-9" strokeWidth={2.2} aria-hidden="true" />
                  </div>
                </div>

                <div className="sm:pt-1">
                  <DialogPrimitive.Description className="max-w-[440px] text-sm font-medium leading-6 text-emerald-50/60 sm:text-[15px] sm:leading-7">
                    <span>{t("description")}</span>
                  </DialogPrimitive.Description>

                  <div className="mt-5 space-y-2">
                    {[
                      t("benefit_no_credits"),
                      t("benefit_models"),
                      t("benefit_tools"),
                    ].map((benefit) => (
                      <div
                        className="flex min-h-10 items-center gap-2.5 rounded-xl border border-emerald-100/15 bg-white/[0.035] px-3 py-2 text-xs font-bold leading-4 text-emerald-50/75"
                        key={benefit}
                      >
                        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-[#22e5bd] text-[#00372d]">
                          <Check className="size-3" strokeWidth={3} aria-hidden="true" />
                        </span>
                        <span>{benefit}</span>
                      </div>
                    ))}
                  </div>

                  <button
                    className="group mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-[#22e5bd] px-4 py-3 text-sm font-black text-[#00372d] shadow-[0_18px_38px_rgba(34,229,189,0.17)] transition hover:-translate-y-0.5 hover:bg-[#56f2d2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#b9fff1] focus-visible:ring-offset-2 focus-visible:ring-offset-[#002a22]"
                    onClick={viewPlans}
                    type="button"
                  >
                    <Sparkles className="size-4 shrink-0" aria-hidden="true" />
                    <span>{t("cta")}</span>
                    <ArrowRight className="size-4 shrink-0 transition-transform group-hover:translate-x-1" aria-hidden="true" />
                  </button>

                  <p className="mt-3 text-[10px] font-semibold leading-4 text-emerald-50/42 sm:text-[11px]">
                    <span>{t("availability")}</span>
                  </p>
                </div>
              </div>
            </div>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      </DialogPrimitive.Root>

      {!open && (
        <>
          <AnonymousOnboardingSequence />
          <NewUserGiftModal />
        </>
      )}
    </>
  );
}
