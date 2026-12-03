"use client";

import {
  PayPalPricingCheckout,
  PayPalPricingProvider,
} from "@/components/paypal/paypal-pricing-checkout";

export default function MobilePayPalCheckout({
  productId,
  mode,
  isAuthenticated,
  onRequireLogin,
  walletLabel,
  variant = "wallet-only",
}: {
  productId: string;
  mode: "order" | "subscription";
  locale: string;
  isAuthenticated: boolean;
  onRequireLogin: () => void;
  walletLabel: string;
  variant?: "wallet-only";
}) {
  return (
    <PayPalPricingProvider mode={mode} enabled={isAuthenticated}>
      <PayPalPricingCheckout
        productId={productId}
        mode={mode}
        isAuthenticated={isAuthenticated}
        onRequireLogin={onRequireLogin}
        variant={variant}
        walletLabel={walletLabel}
      />
    </PayPalPricingProvider>
  );
}
