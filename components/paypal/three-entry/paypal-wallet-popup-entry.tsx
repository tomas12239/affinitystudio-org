"use client";

import { useState } from "react";
import type { PayPalHostedSession } from "./paypal-three-entry-types";

function isPayPalUrl(value: string) {
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return hostname === "paypal.com" || hostname.endsWith(".paypal.com");
  } catch {
    return false;
  }
}
export function PayPalWalletPopupEntry({
  createHostedSession,
  label = "PayPal",
  redirectingLabel = "Opening PayPal…",
  popupBlockedLabel = "Allow pop-ups and try again.",
  onError,
  className = "min-h-[52px] w-full rounded-lg bg-[#ffc439] px-4 py-3 text-lg font-black italic text-[#003087]",
}: {
  createHostedSession: () => Promise<PayPalHostedSession>;
  label?: string;
  redirectingLabel?: string;
  popupBlockedLabel?: string;
  onError?: (error: unknown) => void;
  className?: string;
}) {
  const [opening, setOpening] = useState(false);

  const openPayPal = async () => {
    if (opening) return;
    const popup = window.open("about:blank", "_blank");
    if (!popup) {
      onError?.(new Error(popupBlockedLabel));
      return;
    }

    popup.opener = null;
    popup.document.title = "PayPal";
    const status = popup.document.createElement("p");
    status.textContent = redirectingLabel;
    status.style.cssText = "font:600 16px system-ui;text-align:center;margin-top:20vh;color:#334155";
    popup.document.body.appendChild(status);

    setOpening(true);
    try {
      const session = await createHostedSession();
      if (!session.approvalUrl || !isPayPalUrl(session.approvalUrl)) {
        throw new Error("Invalid PayPal approval URL");
      }
      popup.location.replace(session.approvalUrl);
    } catch (error) {
      popup.close();
      onError?.(error);
    } finally {
      setOpening(false);
    }
  };

  return (
    <button type="button" disabled={opening} onClick={openPayPal} className={className}>
      <span>{opening ? redirectingLabel : label}</span>
    </button>
  );
}
