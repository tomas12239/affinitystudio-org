"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowRight, Copy, Gift, ShieldCheck, Sparkles } from "lucide-react";
import { useAppContext } from "@/contexts/app";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  CHECKOUT_RETURN_COOLDOWN_KEY, CHECKOUT_RETURN_TTL,
  clearCheckoutReturn, readCheckoutReturn, type CheckoutReturn,
} from "@/lib/payment/checkout-return";

async function checkSession(sessionId: string, signal?: AbortSignal) {
  const response = await fetch("/api/checkout/return-status", {
    method: "POST", cache: "no-store", signal,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ session_id: sessionId }),
  });
  if (!response.ok) throw new Error("Unable to verify checkout");
  return await response.json() as { resumable: boolean; checkout_url?: string };
}

export default function CheckoutReturnPrompt() {
  const t = useTranslations("checkoutReturn");
  const pathname = usePathname();
  const { setShowPricingModal } = useAppContext();
  const closePricing = useRef(setShowPricingModal);
  closePricing.current = setShowPricingModal;
  const [pending, setPending] = useState<CheckoutReturn | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");
  const submitting = useRef(false);
  const resumeController = useRef<AbortController | null>(null);
  const continueButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    let checking = false;
    setPending(null);
    const inspectReturn = async () => {
      if (checking || controller.signal.aborted) return;
      if (/\/(?:pay-success|pay-cancel)(?:\/|$)/.test(window.location.pathname)) {
        clearCheckoutReturn();
        return;
      }
      const record = readCheckoutReturn();
      const url = new URL(window.location.href);
      if (url.searchParams.get("checkout_return") === "cancel") {
        url.searchParams.delete("checkout_return");
        window.history.replaceState(window.history.state, "", url.toString());
      }
      if (url.searchParams.get("from") === "checkout" && url.searchParams.get("status") === "cancel") {
        url.searchParams.delete("from");
        url.searchParams.delete("status");
        window.history.replaceState(window.history.state, "", url.toString());
      }
      if (!record || record.source !== url.pathname + url.search + url.hash) return;
      try {
        const lastShown = Number(sessionStorage.getItem(CHECKOUT_RETURN_COOLDOWN_KEY));
        if (lastShown > 0 && Date.now() - lastShown < CHECKOUT_RETURN_TTL) {
          clearCheckoutReturn();
          return;
        }
      } catch { return; }
      checking = true;
      try {
        const result = await checkSession(record.sessionId, controller.signal);
        if (controller.signal.aborted) return;
        clearCheckoutReturn();
        if (!result.resumable) return;
        sessionStorage.setItem(CHECKOUT_RETURN_COOLDOWN_KEY, String(Date.now()));
        closePricing.current(false);
        setFailed(false);
        setPending(record);
      } catch {
        // No prompt if payment status is uncertain. A later return can retry.
      } finally { checking = false; }
    };
    void inspectReturn();
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) void inspectReturn();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => {
      controller.abort();
      resumeController.current?.abort();
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [pathname]);

  const dismiss = () => {
    resumeController.current?.abort();
    setPending(null);
  };

  const copyCoupon = async () => {
    try {
      await navigator.clipboard.writeText("SEED10");
      setCopyState("copied");
    } catch { setCopyState("failed"); }
  };

  const resume = async () => {
    if (!pending || submitting.current) return;
    submitting.current = true;
    const controller = new AbortController();
    resumeController.current = controller;
    setBusy(true);
    setFailed(false);
    try {
      // Recheck before navigating: the session may have been paid in another tab.
      const result = await checkSession(pending.sessionId, controller.signal);
      if (controller.signal.aborted) return;
      if (!result.resumable || !result.checkout_url) {
        setPending(null);
        return;
      }
      setPending(null);
      try { window.location.assign(result.checkout_url); }
      catch (error) { setPending(pending); throw error; }
    } catch { if (!controller.signal.aborted) setFailed(true); }
    finally { resumeController.current = null; submitting.current = false; setBusy(false); }
  };

  return (
    <Dialog open={Boolean(pending)} onOpenChange={(open) => { if (!open) dismiss(); }}>
      <DialogContent
        data-testid="checkout-return-prompt"
        overlayClassName="z-[11000]"
        className="z-[11001] w-[calc(100%-24px)] max-w-md max-h-[calc(100dvh-24px)] flex flex-col gap-0 overflow-hidden rounded-3xl border-emerald-300/20 bg-[#101b16] bg-[radial-gradient(ellipse_at_top,rgba(16,185,129,0.18),transparent_65%)] p-0 text-white shadow-2xl [overflow-wrap:anywhere] [&>button]:right-2 [&>button]:top-2 [&>button]:flex [&>button]:size-11 [&>button]:items-center [&>button]:justify-center"
        onOpenAutoFocus={(event) => { event.preventDefault(); continueButton.current?.focus({ preventScroll: true }); }}
        onCloseAutoFocus={(event) => event.preventDefault()}
      >
        <div className="min-h-0 space-y-4 overflow-y-auto overscroll-contain px-5 pb-5 pt-12 sm:px-7">
          <div className="space-y-4 text-center">
            <p className="mx-auto inline-flex items-center gap-2 rounded-full border border-emerald-300/20 bg-emerald-400/10 px-3 py-1.5 text-[11px] font-bold tracking-[0.16em] text-emerald-200"><Sparkles aria-hidden="true" className="size-3.5 shrink-0" /><span>{t("eyebrow")}</span></p>
            <DialogTitle className="text-[1.75rem] font-bold leading-[1.12] tracking-tight sm:text-[2rem]"><span>{t("title")}</span></DialogTitle>
            <DialogDescription className="text-sm leading-relaxed text-zinc-300"><span>{t("description")}</span></DialogDescription>
          </div>
          <div className="text-center">
            <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-emerald-300/10 text-emerald-300"><Gift aria-hidden="true" className="size-7" /></div>
            <p className="text-5xl font-black tracking-tight text-emerald-300 sm:text-6xl"><span>{t("badge")}</span></p>
          </div>
          <div className="rounded-2xl border-2 border-dashed border-emerald-300/40 bg-emerald-300/[0.05] p-4 text-center">
            <p className="text-[10px] font-semibold tracking-[0.18em] text-zinc-300"><span>{t("couponLabel")}</span></p>
            <p translate="no" className="notranslate my-2 select-all font-mono text-3xl font-bold tracking-[0.16em] text-white"><span>SEED10</span></p>
            <Button variant="ghost" onClick={() => void copyCoupon()} className="h-auto min-h-11 w-full whitespace-normal border border-emerald-300/20 bg-emerald-300/10 px-3 py-2.5 text-emerald-200 hover:bg-emerald-300/20 hover:text-emerald-100"><Copy aria-hidden="true" className="size-4 shrink-0" /><span>{t("copyButton")}</span></Button>
            <div role="status" aria-live="polite" className="text-xs leading-relaxed">
              <p hidden={copyState !== "copied"} className="pt-2 text-emerald-300"><span>{t("copied")}</span></p>
              <p hidden={copyState !== "failed"} className="pt-2 text-amber-200"><span>{t("copyFailed")}</span></p>
            </div>
          </div>
          <p hidden={!failed} role="status" className="text-sm text-amber-300"><span>{t("error")}</span></p>
        </div>
        <div className="grid shrink-0 gap-2 border-t border-white/5 bg-[#101b16] px-5 pb-[max(16px,env(safe-area-inset-bottom))] pt-4 sm:px-7">
          <Button ref={continueButton} disabled={busy} onClick={() => void resume()} className="h-auto min-h-12 w-full whitespace-normal bg-gradient-to-r from-emerald-400 to-green-400 px-4 py-3 text-base font-semibold text-emerald-950 shadow-[0_8px_28px_rgba(16,185,129,0.22)] hover:from-emerald-300 hover:to-green-300 focus-visible:ring-emerald-300 focus-visible:ring-offset-[#101b16]" aria-busy={busy}>
            <span>{t("continue")}</span><ArrowRight aria-hidden="true" />
          </Button>
          <p className="flex items-center justify-center gap-1.5 text-center text-xs leading-relaxed text-zinc-400"><ShieldCheck aria-hidden="true" className="size-3.5 shrink-0" /><span>{t("checkoutHint")}</span></p>
          <Button variant="ghost" onClick={dismiss} className="h-auto min-h-12 w-full whitespace-normal px-4 py-3 text-zinc-300 hover:bg-white/10 hover:text-white"><span>{t("dismiss")}</span></Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
