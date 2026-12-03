"use client";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  FUNDING,
  PayPalButtons,
  PayPalCardFieldsProvider,
  PayPalCVVField,
  PayPalExpiryField,
  PayPalNameField,
  PayPalNumberField,
  usePayPalCardFields,
} from "@paypal/react-paypal-js";
import { CreditCard, Loader2, LockKeyhole, ShieldCheck } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { PayPalCheckoutMode, PayPalSdkCallbacks, PayPalThreeEntryCopy } from "./paypal-three-entry-types";

const fieldClassName = "h-[58px] w-full overflow-hidden rounded-xl bg-white [&>iframe]:h-full [&>iframe]:w-full";
const fieldStyle = {
  input: {
    border: "1px solid #d6d3d1",
    borderRadius: "12px",
    color: "#171717",
    "font-family": "Arial, sans-serif",
    "font-size": "16px",
    "font-weight": "500",
    "line-height": "22px",
    outline: "none",
    padding: "16px",
  },
  ".invalid": { border: "1px solid #d6d3d1", color: "#171717" },
  ":focus": { border: "1px solid #e0a800", boxShadow: "0 0 0 2px rgba(255,196,57,.22)" },
};

const expectedCardFieldFrames = new Set([
  "paypal_card_number_field",
  "paypal_card_expiry_field",
  "paypal_card_cvv_field",
  "paypal_card_name_field",
]);

function CardForm({
  copy,
  onError,
  onReady,
}: {
  copy: PayPalThreeEntryCopy;
  onError?: (error: unknown) => void;
  onReady: () => void;
}) {
  const { cardFieldsForm } = usePayPalCardFields();
  const [submitting, setSubmitting] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const form = formRef.current;
    if (!cardFieldsForm || !form) return;

    const watchedFrames = new WeakSet<HTMLIFrameElement>();
    const loadedFrames = new WeakSet<HTMLIFrameElement>();

    const reportReady = () => {
      const loadedTitles = new Set(
        Array.from(form.querySelectorAll("iframe"))
          .filter((frame) => loadedFrames.has(frame))
          .map((frame) => frame.title)
      );
      if ([...expectedCardFieldFrames].every((title) => loadedTitles.has(title))) {
        onReady();
      }
    };

    const watchFrames = () => {
      for (const frame of form.querySelectorAll("iframe")) {
        if (watchedFrames.has(frame)) continue;
        watchedFrames.add(frame);
        frame.addEventListener(
          "load",
          () => {
            loadedFrames.add(frame);
            reportReady();
          },
          { once: true }
        );
      }
    };

    const observer = new MutationObserver(watchFrames);
    observer.observe(form, { childList: true, subtree: true });
    watchFrames();
    return () => observer.disconnect();
  }, [cardFieldsForm, onReady]);

  const submit = async () => {
    if (!cardFieldsForm || submitting) return;
    setSubmitting(true);
    try {
      const state = await cardFieldsForm.getState();
      if (!state.isFormValid) throw new Error(copy.cardInvalid);
      await cardFieldsForm.submit();
    } catch (error) {
      onError?.(error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div ref={formRef} className="space-y-5">
      <div className="space-y-2">
        <label className="text-sm font-semibold text-stone-200">{copy.cardNumber}</label>
        <PayPalNumberField className={fieldClassName} placeholder={copy.cardNumberPlaceholder} />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-3">
        <div className="space-y-2">
          <label className="text-sm font-semibold text-stone-200">{copy.expiry}</label>
          <PayPalExpiryField className={fieldClassName} placeholder={copy.expiryPlaceholder} />
        </div>
        <div className="space-y-2">
          <label className="text-sm font-semibold text-stone-200">{copy.securityCode}</label>
          <PayPalCVVField className={fieldClassName} placeholder={copy.securityCodePlaceholder} />
        </div>
      </div>
      <div className="space-y-2">
        <label className="text-sm font-semibold text-stone-200">{copy.cardholderName}</label>
        <PayPalNameField className={fieldClassName} placeholder={copy.cardholderPlaceholder} />
      </div>
      <Button
        type="button"
        disabled={!cardFieldsForm || submitting}
        onClick={submit}
        className="h-auto min-h-14 w-full whitespace-normal rounded-xl bg-[#ffc439] px-4 py-3 text-sm font-extrabold leading-tight text-[#111820] hover:bg-[#f4b931] sm:text-base"
      >
        {submitting ? <Loader2 className="h-5 w-5 animate-spin" /> : <LockKeyhole className="h-5 w-5" />}
        <span>{submitting ? copy.processingCard : copy.payByCard}</span>
      </Button>
    </div>
  );
}

function OneTimeCardEntry({
  copy,
  createOrder,
  onCardApprove,
  onError,
}: {
  copy: PayPalThreeEntryCopy;
  createOrder: () => Promise<string>;
  onCardApprove: (data: { orderID: string }) => Promise<void>;
  onError?: (error: unknown) => void;
}) {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  const markReady = useCallback(() => {
    setReady(true);
    setUnavailable(false);
  }, []);

  useEffect(() => {
    if (!open || ready) return;
    const timer = window.setTimeout(() => setUnavailable(true), 12000);
    return () => window.clearTimeout(timer);
  }, [open, ready]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <Button
        type="button"
        onClick={() => { setReady(false); setUnavailable(false); setOpen(true); }}
        className="h-auto min-h-[52px] w-full whitespace-normal rounded-lg border border-white/10 bg-[#2b2d2f] px-3 py-3 text-sm font-bold leading-tight text-white hover:bg-[#36383b] sm:text-base"
      >
        <CreditCard className="h-6 w-6" />
        <span>{copy.cardButton}</span>
      </Button>
      <DialogContent
        overlayClassName="!z-[10010]"
        className="!z-[10011] max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-xl overflow-y-auto rounded-2xl border-[#4a3920] bg-[#11100e] p-0 text-stone-100 sm:max-h-[92vh] sm:w-full"
      >
        <div className="border-b border-white/10 px-4 pb-5 pt-5 sm:px-8 sm:pt-6">
          <DialogHeader>
            <DialogTitle className="text-2xl font-extrabold">{copy.cardTitle}</DialogTitle>
            <DialogDescription className="mt-2 leading-6 text-stone-400">{copy.cardDescription}</DialogDescription>
          </DialogHeader>
        </div>
        <div className="px-4 pb-5 pt-5 sm:px-8 sm:pb-7 sm:pt-6">
          <div className="relative min-h-80" aria-busy={!ready}>
            <div className={ready ? "" : "pointer-events-none opacity-0"}>
              <PayPalCardFieldsProvider
                createOrder={createOrder}
                onApprove={async (data) => { await onCardApprove({ orderID: data.orderID }); setOpen(false); }}
                onError={(error) => onError?.(error)}
                style={fieldStyle}
              >
                <CardForm copy={copy} onError={onError} onReady={markReady} />
              </PayPalCardFieldsProvider>
            </div>
            {!ready && (
              <div className="absolute inset-0 flex min-h-80 items-center justify-center">
                {unavailable ? (
                  <div className="rounded-xl border border-amber-400/20 p-5 text-center text-sm text-stone-300">
                    <ShieldCheck className="mx-auto mb-3 h-6 w-6 text-[#ffc439]" />
                    <span>{copy.cardUnavailable}</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-stone-400">
                    <Loader2 className="h-5 w-5 animate-spin" /><span>{copy.cardLoading}</span>
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="mt-5 flex items-center justify-center gap-2 text-xs text-stone-500">
            <ShieldCheck className="h-4 w-4 text-emerald-500" /><span>{copy.poweredBy}</span>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function PayPalCardEntry({
  mode,
  copy,
  createOrder,
  onCardApprove,
  subscriptionCallbacks,
  onError,
}: {
  mode: PayPalCheckoutMode;
  copy: PayPalThreeEntryCopy;
  createOrder: () => Promise<string>;
  onCardApprove: (data: { orderID: string }) => Promise<void>;
  subscriptionCallbacks?: PayPalSdkCallbacks;
  onError?: (error: unknown) => void;
}) {
  if (mode === "order") {
    return <OneTimeCardEntry copy={copy} createOrder={createOrder} onCardApprove={onCardApprove} onError={onError} />;
  }
  if (!subscriptionCallbacks) return null;
  return (
    <PayPalButtons
      fundingSource={FUNDING.CARD}
      style={{ height: 52, layout: "vertical", shape: "rect" }}
      createSubscription={subscriptionCallbacks.createSubscription}
      onApprove={subscriptionCallbacks.onApprove}
      onCancel={subscriptionCallbacks.onCancel}
      onError={subscriptionCallbacks.onError}
    />
  );
}
