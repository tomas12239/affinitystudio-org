"use client";

import { useEffect, useState } from "react";
import { signIn } from "@/lib/draft-sign-in";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { Gift, Sparkles, Zap } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useAppContext } from "@/contexts/app";

const SESSION_KEY = "affinitystudio_new_user_gift_dismissed_session";
const FOREVER_KEY = "affinitystudio_new_user_gift_dismissed_forever";

export default function NewUserGiftModal() {
  const t = useTranslations("new_user_gift_modal");
  const signT = useTranslations("sign_modal");
  const pathname = usePathname();
  const { status } = useSession();
  const { user, showSignModal, showPricingModal } = useAppContext();
  const [open, setOpen] = useState(false);
  const [dontRemind, setDontRemind] = useState(false);
  const [signingIn, setSigningIn] = useState(false);

  useEffect(() => {
    if (status !== "unauthenticated" || user || showSignModal || showPricingModal) return;
    const isHomepage = /^\/(?:[a-z]{2}(?:-[a-z]{2})?)?\/?$/i.test(pathname);
    if (!isHomepage) return;
    if (/\/auth|\/login\/confirm|\/pay-success/.test(pathname)) return;
    try {
      if (sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(FOREVER_KEY)) return;
    } catch {}

    let timer: number | undefined;
    let suppressedByGenerator = false;

    const suppressForSession = () => {
      suppressedByGenerator = true;
      if (timer) window.clearTimeout(timer);
      try {
        sessionStorage.setItem(SESSION_KEY, "1");
      } catch {}
    };

    const scheduleWhenIdle = () => {
      if (suppressedByGenerator) return;
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        try {
          if (sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(FOREVER_KEY)) return;
        } catch {}
        setOpen(true);
      }, 10_000);
    };

    const handleInteraction = (event: Event) => {
      const target = event.target;
      if (target instanceof Element && target.closest("[data-generation-workspace]")) {
        suppressForSession();
        return;
      }
      scheduleWhenIdle();
    };

    scheduleWhenIdle();
    document.addEventListener("pointerdown", handleInteraction, true);
    document.addEventListener("keydown", handleInteraction, true);
    document.addEventListener("touchstart", handleInteraction, true);
    document.addEventListener("input", handleInteraction, true);
    document.addEventListener("change", handleInteraction, true);
    window.addEventListener("scroll", scheduleWhenIdle, { passive: true });

    return () => {
      if (timer) window.clearTimeout(timer);
      document.removeEventListener("pointerdown", handleInteraction, true);
      document.removeEventListener("keydown", handleInteraction, true);
      document.removeEventListener("touchstart", handleInteraction, true);
      document.removeEventListener("input", handleInteraction, true);
      document.removeEventListener("change", handleInteraction, true);
      window.removeEventListener("scroll", scheduleWhenIdle);
    };
  }, [pathname, showPricingModal, showSignModal, status, user]);

  const dismiss = () => {
    setOpen(false);
    try {
      sessionStorage.setItem(SESSION_KEY, "1");
      if (dontRemind) localStorage.setItem(FOREVER_KEY, "1");
    } catch {}
  };

  const handleGoogleSignIn = () => {
    setSigningIn(true);
    void signIn("google").finally(() => setSigningIn(false));
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) dismiss(); else setOpen(true); }}>
      <DialogContent
        overlayClassName="bg-black/85 backdrop-blur-[2px]"
        className="w-[calc(100vw-28px)] max-w-[540px] max-h-[calc(100svh-24px)] overflow-y-auto border border-emerald-300/15 bg-[radial-gradient(circle_at_top,rgba(52,211,153,0.09),transparent_38%),linear-gradient(160deg,#0b2119_0%,#071710_100%)] p-5 text-white shadow-[0_28px_90px_rgba(0,0,0,0.6)] sm:p-7 [&>button]:text-emerald-100/65 [&>button:hover]:bg-emerald-300/10 [&>button:hover]:text-white"
      >
        <div className="mx-auto w-full max-w-[440px]">
          <DialogHeader className="text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-emerald-300/20 bg-emerald-300/10 text-emerald-300 shadow-[0_12px_36px_rgba(16,185,129,0.12)]"><Gift className="h-7 w-7" /></span>
            <p className="mt-3 text-xs font-bold uppercase tracking-[0.2em] text-emerald-300"><span>{t("badge")}</span></p>
            <DialogTitle className="text-2xl font-black text-white"><span>{t("title")}</span></DialogTitle>
            <DialogDescription className="text-sm leading-relaxed text-emerald-50/55"><span>{t("subtitle")}</span></DialogDescription>
          </DialogHeader>
          <div className="my-5 rounded-2xl border border-emerald-300/15 bg-emerald-300/[0.065] p-4 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.035)]"><b className="text-xl text-emerald-300"><span>{t("reward")}</span></b><p className="mt-1 text-sm text-emerald-50/55"><span>{t("body")}</span></p></div>
          <div className="grid gap-2 text-sm text-emerald-50/75"><p className="flex items-center gap-2"><Zap className="h-4 w-4 text-emerald-300" /><span>{t("benefit_speed")}</span></p><p className="flex items-center gap-2"><Sparkles className="h-4 w-4 text-emerald-300" /><span>{t("benefit_quality")}</span></p><p className="flex items-center gap-2"><Gift className="h-4 w-4 text-emerald-300" /><span>{t("benefit_no_payment")}</span></p></div>
          <Button type="button" onClick={handleGoogleSignIn} disabled={signingIn} className="mt-6 h-12 w-full rounded-xl border border-emerald-200/35 bg-emerald-400 font-bold text-emerald-950 shadow-[0_14px_34px_rgba(16,185,129,0.2)] hover:bg-emerald-300"><span>{signingIn ? signT("signing_in") : signT("google_sign_in")}</span></Button>
          <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 text-xs text-emerald-50/40"><input type="checkbox" checked={dontRemind} onChange={(event) => setDontRemind(event.target.checked)} className="accent-emerald-400" /><span>{t("dont_remind")}</span></label>
          <button type="button" onClick={dismiss} className="mt-3 w-full text-sm font-semibold text-emerald-50/55 hover:text-white"><span>{t("later")}</span></button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
