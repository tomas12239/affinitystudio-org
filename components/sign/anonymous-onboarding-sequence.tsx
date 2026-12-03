"use client";

import { useEffect, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname, useRouter } from "next/navigation";
import { ArrowRight, Sparkles, X } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAppContext } from "@/contexts/app";
import { trackAnalyticsEvent } from "@/lib/analytics";
import { NEW_USER_TRIAL_CREDITS } from "@/lib/new-user-trial";

type OnboardingPhase = "hidden" | "gift" | "seedance";

const FREE_CREDITS = NEW_USER_TRIAL_CREDITS;
const GIFT_DURATION_MS = 3_000;
const SEQUENCE_SESSION_KEY = "seedimagine_anonymous_onboarding_v1_seen";
const LEGACY_GIFT_SESSION_KEY = "seedimagine_new_user_gift_dismissed_session";
const SHOWCASE_MEDIA_BASE_URL = (
  process.env.NEXT_PUBLIC_SHOWCASE_MEDIA_BASE_URL ||
  "https://pub-7e27f4a2a38a44f8865a5fbb4ae45cba.r2.dev"
).replace(/\/$/, "");
const SEEDANCE_PROMO_VIDEO = `${SHOWCASE_MEDIA_BASE_URL}/showcase/2026-07/hq/cinematic-snowy-cabin.mp4`;
const SEEDANCE_PROMO_POSTER = `${SHOWCASE_MEDIA_BASE_URL}/showcase/2026-07/hq/cinematic-snowy-cabin-hq.jpg`;

export default function AnonymousOnboardingSequence() {
  const t = useTranslations("anonymous_onboarding");
  const signT = useTranslations("sign_modal");
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const isHomepage = pathname === "/" || pathname === `/${locale}` || pathname === `/${locale}/`;
  const { status } = useSession();
  const {
    user,
    showSignModal,
    showPricingModal,
    setShowSignModal,
  } = useAppContext();
  const [phase, setPhase] = useState<OnboardingPhase>("hidden");
  const startedRef = useRef(false);

  useEffect(() => {
    if (isHomepage) return;
    if (status !== "unauthenticated" || user || showSignModal || showPricingModal) {
      return;
    }
    if (/\/auth|\/login\/confirm|\/pay-success/.test(pathname)) return;
    if (startedRef.current) return;

    try {
      if (sessionStorage.getItem(SEQUENCE_SESSION_KEY)) return;
      sessionStorage.setItem(SEQUENCE_SESSION_KEY, "1");
      // Keep the existing delayed gift modal intact, but do not stack it over
      // this new anonymous onboarding sequence in the same session.
      sessionStorage.setItem(LEGACY_GIFT_SESSION_KEY, "1");
    } catch {
      // The sequence can still run once for this mounted layout.
    }

    startedRef.current = true;
    setPhase("gift");
  }, [isHomepage, pathname, showPricingModal, showSignModal, status, user]);

  useEffect(() => {
    if (phase !== "gift") return;
    const timer = window.setTimeout(() => setPhase("seedance"), GIFT_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  useEffect(() => {
    if (isHomepage || status === "authenticated" || user || showSignModal || showPricingModal) {
      setPhase("hidden");
    }
  }, [isHomepage, showPricingModal, showSignModal, status, user]);

  const dismissSequence = () => setPhase("hidden");

  const handleSignIn = () => {
    trackAnalyticsEvent("header_sign_in_clicked", {
      action: "open_sign_in",
      source: "anonymous_150_credit_popup",
    });
    setPhase("hidden");
    setShowSignModal(true);
  };

  const handleTrySeedance = () => {
    setPhase("hidden");
    const seedancePath = locale === "en" ? "/seedance-2-5" : `/${locale}/seedance-2-5`;
    if (pathname === seedancePath) {
      document
        .getElementById("seedance-2-5-generator")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    router.push(seedancePath);
  };

  if (isHomepage) return null;

  return (
    <>
      {phase === "gift" && (
        <aside
          aria-label={t("gift_badge")}
          aria-live="polite"
          className="fixed right-3 top-20 z-[70] w-[calc(100vw-24px)] max-w-[440px] animate-in overflow-hidden rounded-[24px] border border-white/20 bg-[radial-gradient(circle_at_-5%_110%,rgba(34,211,238,0.34),transparent_48%),radial-gradient(circle_at_105%_105%,rgba(163,230,53,0.38),transparent_52%),linear-gradient(135deg,#14212a_0%,#0b1418_46%,#1c2d1b_100%)] px-5 pb-5 pt-4 text-white shadow-[0_30px_90px_rgba(0,0,0,0.7),inset_0_1px_0_rgba(255,255,255,0.1)] duration-300 fade-in slide-in-from-right-5 sm:right-6 sm:top-28 sm:px-6 sm:pb-6 sm:pt-5"
          role="dialog"
        >
          <div className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/[0.035]" />
          <div className="pointer-events-none absolute left-[18%] top-[19%] size-1 rounded-full bg-cyan-200/35 shadow-[74px_36px_0_rgba(163,230,53,0.28),225px_-32px_0_rgba(255,255,255,0.16),290px_62px_0_rgba(34,211,238,0.25)]" />
          <button
            aria-label={signT("close_title")}
            className="absolute right-3 top-3 grid size-9 place-items-center rounded-full text-zinc-400 transition hover:bg-white/10 hover:text-white sm:right-4 sm:top-4"
            onClick={dismissSequence}
            type="button"
          >
            <X aria-hidden="true" className="size-4" />
            <span className="sr-only">{signT("close_title")}</span>
          </button>

          <div className="pr-12 text-sm font-semibold tracking-[-0.01em] text-zinc-300 sm:text-base">
            <span>{t("gift_badge")}</span>
          </div>
          <div className="relative mt-6 flex flex-wrap items-baseline justify-center gap-x-2.5 gap-y-1 text-center sm:mt-7">
            <strong className="text-[clamp(2.45rem,11vw,3.3rem)] font-black leading-none tracking-[-0.055em] text-[#e7ff9a] [text-shadow:0_0_28px_rgba(190,242,100,0.14)]" translate="no">
              {FREE_CREDITS}
            </strong>
            <span className="text-[clamp(1.8rem,8vw,2.4rem)] font-black leading-none tracking-[-0.045em] text-[#e7ff9a] [text-shadow:0_0_28px_rgba(190,242,100,0.14)]">
              {t("gift_credits")}
            </span>
          </div>
          <p className="relative mt-4 flex flex-wrap items-baseline justify-center gap-x-1.5 gap-y-1 text-center text-sm font-medium leading-7 text-zinc-400 sm:text-[15px]">
            <span>{t("gift_discount_lead")}</span>{" "}
            <span className="text-xl font-black tracking-[-0.035em] text-[#e7ff9a] sm:text-2xl">{t("gift_discount_value")}</span>{" "}
            <span>{t("gift_discount_tail")}</span>
          </p>
          <Button
            className="relative mt-5 min-h-[52px] w-full whitespace-normal rounded-[13px] bg-white px-5 py-3 text-[15px] font-black text-black shadow-[0_14px_34px_rgba(0,0,0,0.24)] hover:bg-zinc-100"
            onClick={handleSignIn}
            type="button"
          >
            <span>{t("gift_cta")}</span>
          </Button>
        </aside>
      )}

      <Dialog
        open={phase === "seedance"}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) dismissSequence();
        }}
      >
        <DialogContent
          overlayClassName="bg-black/88 backdrop-blur-[5px]"
          className="max-h-[calc(100svh-24px)] w-[calc(100vw-24px)] max-w-[640px] gap-0 overflow-y-auto rounded-[26px] border border-white/10 bg-[#111216] p-2 text-white shadow-[0_32px_110px_rgba(0,0,0,0.8)] sm:p-3 [&>button]:right-4 [&>button]:top-4 [&>button]:z-20 [&>button]:grid [&>button]:size-10 [&>button]:place-items-center [&>button]:rounded-full [&>button]:bg-black/55 [&>button]:text-white [&>button]:opacity-100 [&>button]:backdrop-blur"
        >
          <div className="relative aspect-[16/9] overflow-hidden rounded-[19px] border border-white/10 bg-[#111216]">
            <video
              aria-label={t("seedance_video_label")}
              autoPlay
              className="absolute inset-0 h-full w-full object-cover"
              loop
              muted
              playsInline
              poster={SEEDANCE_PROMO_POSTER}
              preload="metadata"
            >
              <source src={SEEDANCE_PROMO_VIDEO} type="video/mp4" />
            </video>
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/5 to-black/10" />
            <div className="absolute inset-x-0 bottom-0 p-5 text-left sm:p-7">
              <div className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.19em] text-amber-300">
                <Sparkles aria-hidden="true" className="size-3.5" />
                <span>{t("seedance_badge")}</span>
              </div>
              <p className="mt-2 text-[clamp(1.65rem,7vw,3rem)] font-black uppercase leading-none tracking-[-0.045em] text-white drop-shadow-lg" translate="no">
                Seedance <span className="text-amber-300">2.5</span>
              </p>
            </div>
          </div>

          <div className="px-4 pb-4 pt-6 text-center sm:px-8 sm:pb-7 sm:pt-7">
            <DialogHeader className="items-center text-center">
              <DialogTitle className="text-2xl font-black leading-tight tracking-[-0.03em] text-white sm:text-3xl">
                <span>{t("seedance_title")}</span>
              </DialogTitle>
              <DialogDescription className="mx-auto mt-2 max-w-[500px] text-sm font-medium leading-6 text-zinc-400">
                <span>{t("seedance_description")}</span>
              </DialogDescription>
            </DialogHeader>

            <Button
              className="mt-6 min-h-12 w-full whitespace-normal rounded-xl bg-emerald-400 px-5 py-3 text-sm font-black text-emerald-950 shadow-[0_14px_34px_rgba(52,211,153,0.2)] hover:bg-emerald-300 sm:w-auto sm:min-w-[300px]"
              onClick={handleTrySeedance}
              type="button"
            >
              <span>{t("seedance_cta")}</span>
              <ArrowRight aria-hidden="true" className="size-4" />
            </Button>
            <button
              className="mt-2 min-h-10 w-full text-xs font-bold text-zinc-500 transition hover:text-white"
              onClick={dismissSequence}
              type="button"
            >
              <span>{t("seedance_later")}</span>
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
