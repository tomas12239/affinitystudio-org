import type { DeviceInfo } from "@/lib/device-info";
import type { PaymentProduct } from "@/lib/payment/catalog";
import type { CheckoutExitProvider } from "@/lib/payment/checkout-exit-return";

export type RestartCheckoutInput = {
  provider: CheckoutExitProvider;
  product: PaymentProduct;
  checkoutAttemptId: string;
  cancelUrl: string;
  deviceInfo: DeviceInfo;
};

function endpointFor(provider: CheckoutExitProvider, interval: PaymentProduct["interval"]) {
  if (provider === "stripe") return "/api/checkout";
  if (provider === "paypal") return interval === "one-time" ? "/api/paypal/order" : "/api/paypal/subscription/prepare";
  return `/api/${provider}/checkout`;
}

export async function restartCheckoutFromExitOffer({ provider, product, checkoutAttemptId, cancelUrl, deviceInfo }: RestartCheckoutInput): Promise<{ checkoutUrl: string }> {
  const response = await fetch(endpointFor(provider, product.interval), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...product, product_id: product.product_id, checkout_attempt_id: checkoutAttemptId, cancel_url: cancelUrl, device_info: deviceInfo, ...deviceInfo }),
  });
  const payload = await response.json() as { code?: number; message?: string; data?: { checkout_url?: string; approval_url?: string } };
  const checkoutUrl = payload.data?.checkout_url || payload.data?.approval_url;
  if (!response.ok || payload.code !== 0 || !checkoutUrl) throw new Error(payload.message || "Checkout failed");
  return { checkoutUrl };
}
