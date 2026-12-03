"use client";

import { FUNDING, PayPalButtons } from "@paypal/react-paypal-js";
import { ReactNode } from "react";
import type { PayPalCheckoutMode, PayPalSdkCallbacks } from "./paypal-three-entry-types";

export function PayPalCreditEntry({
  mode,
  createOrder,
  createSubscription,
  onApprove,
  onCancel,
  onError,
  fallback = null,
}: PayPalSdkCallbacks & { mode: PayPalCheckoutMode; fallback?: ReactNode }) {
  return (
    <PayPalButtons
      fundingSource={FUNDING.CREDIT}
      forceReRender={[mode]}
      style={{ height: 52, label: "paypal", layout: "vertical", shape: "rect" }}
      createOrder={mode === "order" ? createOrder : undefined}
      createSubscription={mode === "subscription" ? createSubscription : undefined}
      onApprove={onApprove}
      onCancel={onCancel}
      onError={onError}
    >
      {fallback}
    </PayPalButtons>
  );
}
