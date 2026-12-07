import type { Metadata } from "next";
import Stripe from "stripe";
import { redirect } from "next/navigation";
import { normalizeLocale } from "@/i18n/locale";
import { reconcileAnywayOrderOnReturn } from "@/lib/payment/anyway-fulfillment";
import { findOrderByOrderNo } from "@/models/order";
import { handleOrderSession } from "@/services/order";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: true,
  },
};

export default async function PaySuccessPage({
  params,
}: {
  params: Promise<{ locale: string; session_id: string }>;
}) {
  const { locale, session_id } = await params;
  const safeLocale = normalizeLocale(locale);
  const localePrefix = safeLocale === "en" ? "" : `/${safeLocale}`;
  const rawId = decodeURIComponent((session_id || "").trim());
  const baseUrl = (
    process.env.NEXT_PUBLIC_BASE_URL || "https://www.affinitystudio.org"
  )
    .trim()
    .replace(/\/$/, "");
  const defaultSuccessBase =
    safeLocale === "en"
      ? process.env.NEXT_PUBLIC_PAY_SUCCESS_URL || "/"
      : `${baseUrl}${localePrefix}/`;
  const failPath =
    safeLocale === "en"
      ? process.env.NEXT_PUBLIC_PAY_FAIL_URL || "/pricing/"
      : `${baseUrl}${localePrefix}/pricing/`;

  let targetUrl = failPath;

  try {
    // 1. Anyway Checkout return: session_id is our order_no in affinitystudio_orders
    if (rawId && !rawId.startsWith("cs_")) {
      const existingOrder = await findOrderByOrderNo(rawId);
      if (existingOrder && existingOrder.status !== "deleted") {
        // Authoritative double-insurance: check GET /v1/checkout-sessions/{id} -> GET /v1/orders/{orderId}
        // and atomically fulfill if Anyway confirms status === "PAID" before the async webhook lands.
        const order = await reconcileAnywayOrderOnReturn(existingOrder);

        const successUrl = new URL(defaultSuccessBase, baseUrl);
        successUrl.searchParams.set("payment_success", "true");
        successUrl.searchParams.set("order_no", order.order_no);
        if (typeof order.amount === "number" && Number.isFinite(order.amount)) {
          successUrl.searchParams.set("amount", String(order.amount));
        }
        if (order.currency) {
          successUrl.searchParams.set("currency", order.currency.toUpperCase());
        }
        if (order.product_id) {
          successUrl.searchParams.set("product_id", order.product_id);
        }
        targetUrl = successUrl.toString();
      }
    } else if (rawId.startsWith("cs_") && process.env.STRIPE_PRIVATE_KEY) {
      // 2. Legacy Stripe Checkout return fallback (only when Stripe key is configured)
      const stripe = new Stripe(process.env.STRIPE_PRIVATE_KEY, {
        httpClient: Stripe.createFetchHttpClient(),
      });
      const session = await stripe.checkout.sessions.retrieve(rawId);
      await handleOrderSession(session);

      const successUrl = new URL(
        process.env.NEXT_PUBLIC_PAY_SUCCESS_URL || "/",
        baseUrl,
      );
      successUrl.searchParams.set("payment_success", "true");
      successUrl.searchParams.set("order_no", rawId);
      if (session.amount_total != null) {
        successUrl.searchParams.set("amount", String(session.amount_total));
      }
      if (session.currency) {
        successUrl.searchParams.set("currency", session.currency.toUpperCase());
      }
      targetUrl = successUrl.toString();
    }
  } catch (error) {
    console.error("[PaySuccess] Failed to resolve checkout return:", {
      message: error instanceof Error ? error.message : String(error),
    });
    targetUrl = failPath;
  }

  // Call Next.js redirect() outside try/catch so NEXT_REDIRECT is never swallowed
  redirect(targetUrl);
}
