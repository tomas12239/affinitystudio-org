"use client";

import { PayPalCardEntry } from "./paypal-card-entry";
import { PayPalCreditEntry } from "./paypal-credit-entry";
import { usePayPalThreeEntrySdk } from "./paypal-three-entry-sdk-provider";
import { PayPalWalletPopupEntry } from "./paypal-wallet-popup-entry";
import type {
  PayPalCheckoutMode,
  PayPalHostedSession,
  PayPalSdkCallbacks,
  PayPalThreeEntryCopy,
} from "./paypal-three-entry-types";

export function PayPalThreeEntryCheckout({
  mode,
  copy,
  isAuthenticated,
  onRequireLogin,
  createHostedSession,
  createCardOrder,
  onCardApprove,
  sdkCallbacks,
  onError,
  variant = "full",
  walletLabel,
}: {
  mode: PayPalCheckoutMode;
  copy: PayPalThreeEntryCopy;
  isAuthenticated: boolean;
  onRequireLogin: () => void;
  createHostedSession: () => Promise<PayPalHostedSession>;
  createCardOrder: () => Promise<string>;
  onCardApprove: (data: { orderID: string }) => Promise<void>;
  sdkCallbacks: PayPalSdkCallbacks;
  onError?: (error: unknown) => void;
  variant?: "full" | "wallet-only";
  walletLabel?: string;
}) {
  const sdk = usePayPalThreeEntrySdk();

  if (!isAuthenticated) {
    return null;
  }

  if (!sdk || sdk.mode !== mode || sdk.status === "error") {
    return (
      <div className="rounded-lg border border-red-400/30 p-3 text-sm text-red-600">
        <span>{copy.sdkError}</span>
      </div>
    );
  }

  if (sdk.status === "loading") {
    return <div className="min-h-[52px] text-center text-sm"><span>{copy.loading}</span></div>;
  }

  return (
    <div className="space-y-3">
      <PayPalWalletPopupEntry
        createHostedSession={createHostedSession}
        label={walletLabel || copy.walletButton}
        redirectingLabel={copy.redirecting}
        popupBlockedLabel={copy.popupBlocked}
        onError={onError}
        className={
          variant === "wallet-only"
            ? "min-h-[54px] w-full rounded-2xl border border-white/15 bg-white/[0.06] px-4 py-3 font-mono text-base font-bold text-white transition-colors hover:bg-white/[0.1] disabled:opacity-60"
            : undefined
        }
      />
      {variant === "full" && (
        <>
          <PayPalCreditEntry mode={mode} {...sdkCallbacks} />
          <PayPalCardEntry
            mode={mode}
            copy={copy}
            createOrder={createCardOrder}
            onCardApprove={onCardApprove}
            subscriptionCallbacks={mode === "subscription" ? sdkCallbacks : undefined}
            onError={onError}
          />
        </>
      )}
      <p className="text-center text-xs italic text-stone-500"><span>{copy.poweredBy}</span></p>
    </div>
  );
}
