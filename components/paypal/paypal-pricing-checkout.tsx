"use client";

import {
  getPaymentErrorContext,
  getPaymentRequestId,
  PaymentResponseError,
  reportPaymentError,
  wasPaymentErrorReported,
  type PaymentEntryPoint,
  type PaymentErrorStage,
} from "@/lib/payment/payment-error-client";
import { PayPalThreeEntryCheckout } from "./three-entry/paypal-three-entry-checkout";
import { PayPalThreeEntrySdkProvider } from "./three-entry/paypal-three-entry-sdk-provider";
import {
  createPayPalThreeEntryCopy,
  type PayPalCheckoutMode,
  type PayPalHostedSession,
  type PayPalSdkCallbacks,
} from "./three-entry/paypal-three-entry-types";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useRef } from "react";
import { toast } from "sonner";
import { recoverCheckoutAttempt } from "@/lib/payment/checkout-recovery-client";
import {
  createCheckoutAnalyticsContext,
  rememberPendingPurchase,
  trackAnalyticsEvent,
  type CheckoutAnalyticsContext,
} from "@/lib/analytics";
import {
  buildCheckoutExitReturnUrl,
  dispatchCheckoutExitOffer,
} from "@/lib/payment/checkout-exit-return";

const PAYPAL_ERROR_TOAST_ID = "paypal-checkout-error";
const PAYPAL_CANCEL_TOAST_ID = "paypal-checkout-cancelled";

type CheckoutData = {
  approval_url?: string;
  order_id?: string;
  order_no?: string;
  plan_id?: string;
  subscription_id?: string;
  status?: string;
};

function getPayPalLifecycleErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return String(error);
}

function isPayPalCancellationError(error: unknown) {
  const message = getPayPalLifecycleErrorMessage(error);
  return (
    /window is closed,\s*can not determine type/i.test(message) ||
    /popup (?:window )?(?:was )?closed/i.test(message)
  );
}

export function PayPalPricingProvider({
  children,
  mode,
  enabled = true,
}: {
  children: ReactNode;
  mode: PayPalCheckoutMode;
  enabled?: boolean;
}) {
  const locale = useLocale();

  if (!enabled) return <>{children}</>;

  return (
    <PayPalThreeEntrySdkProvider mode={mode} locale={locale}>
      {children}
    </PayPalThreeEntrySdkProvider>
  );
}

async function parseCheckoutResponse(
  response: Response,
  apiPath: string,
  stage: PaymentErrorStage,
): Promise<CheckoutData> {
  const requestId = getPaymentRequestId(response);
  const body = await response.text();
  let payload: { code?: number; message?: string; data?: CheckoutData } = {};
  try {
    payload = body ? JSON.parse(body) : {};
  } catch (error) {
    throw new PaymentResponseError(
      `PayPal checkout returned an invalid response (HTTP ${response.status})`,
      {
        stage,
        httpStatus: response.status,
        apiPath,
        requestId,
        responseCode: "invalid_json",
      },
      error,
    );
  }
  if (!response.ok || payload.code !== 0 || !payload.data) {
    throw new PaymentResponseError(
      payload.message || `PayPal checkout failed (HTTP ${response.status})`,
      {
        stage,
        httpStatus: response.status,
        apiPath,
        requestId,
        responseCode: payload.code ?? response.status,
      },
    );
  }
  return payload.data;
}

export function PayPalPricingCheckout({
  mode,
  productId,
  isAuthenticated,
  onRequireLogin,
  variant = "full",
  walletLabel,
  analyticsContext,
  amountMinor,
  currency,
}: {
  mode: PayPalCheckoutMode;
  productId: string;
  isAuthenticated: boolean;
  onRequireLogin: () => void;
  variant?: "full" | "wallet-only";
  walletLabel?: string;
  analyticsContext?: CheckoutAnalyticsContext;
  amountMinor?: number;
  currency?: string;
}) {
  const t = useTranslations("pricing.payment.paypal");
  const copy = createPayPalThreeEntryCopy((key) => t(key));
  const attemptIdRef = useRef<string | null>(null);
  const createdOrderNoRef = useRef<string | null>(null);
  const entryPointRef = useRef<PaymentEntryPoint | undefined>(undefined);

  const beginAttempt = () => {
    attemptIdRef.current = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`;
  };

  const reportPayPalCheckoutError = (
    error: unknown,
    fallback: {
      stage: PaymentErrorStage;
      entryPoint?: PaymentEntryPoint;
      apiPath?: string;
      responseCode?: string;
      orderNo?: string;
    },
  ) => {
    if (wasPaymentErrorReported(error)) return;
    const context = getPaymentErrorContext(error);
    reportPaymentError({
      checkoutAttemptId: attemptIdRef.current || undefined,
      provider: "paypal",
      entryPoint: fallback.entryPoint || entryPointRef.current || "paypal_entry",
      stage: context.stage || fallback.stage,
      error,
      errorCode: context.errorCode,
      httpStatus: context.httpStatus,
      apiPath: context.apiPath ?? fallback.apiPath,
      requestId: context.requestId,
      responseCode: context.responseCode ?? fallback.responseCode,
      orderNo: fallback.orderNo || createdOrderNoRef.current || undefined,
      productId,
      metadata: { mode },
    });
  };

  const recoverStartedCheckout = async () => {
    const checkoutAttemptId = attemptIdRef.current || undefined;
    if (!checkoutAttemptId) return undefined;
    const recovered = await recoverCheckoutAttempt({
      checkoutAttemptId,
      provider: "paypal",
      productId,
    });
    if (!recovered?.approval_url) return undefined;
    console.info("[PayPal][Checkout] create_response_recovered", {
      checkoutAttemptId,
      productId,
      orderNo: recovered.order_no,
    });
    return recovered;
  };

  const createSession = async (
    entryPoint: PaymentEntryPoint,
  ): Promise<CheckoutData> => {
    const checkoutAnalytics = createCheckoutAnalyticsContext({
      ...analyticsContext,
      product_id: productId,
      payment_method: "paypal",
    });
    trackAnalyticsEvent("PaymentButtonClicked", checkoutAnalytics);
    beginAttempt();
    const checkoutAttemptId = attemptIdRef.current!;
    const cancelUrl = buildCheckoutExitReturnUrl({
      currentUrl: window.location.href,
      checkoutAttemptId,
      productId,
      provider: "paypal",
    });
    entryPointRef.current = entryPoint;
    createdOrderNoRef.current = null;
    const endpoint = mode === "order" ? "/api/paypal/order" : "/api/paypal/subscription/prepare";
    let response: Response;
    try {
      response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            product_id: productId,
            checkout_attempt_id: checkoutAttemptId,
            cancel_url: cancelUrl,
            analytics_context: checkoutAnalytics,
          }),
        });
    } catch (error) {
      const recovered = await recoverStartedCheckout();
      if (recovered) return recovered;
      reportPayPalCheckoutError(error, {
        stage: "paypal_checkout_api_failed",
        entryPoint,
        apiPath: endpoint,
        responseCode: "network_error",
      });
      throw error;
    }

    try {
      const created = await parseCheckoutResponse(
        response,
        endpoint,
        "paypal_checkout_response_invalid",
      );
      trackAnalyticsEvent("CheckoutCreated", checkoutAnalytics);
      if (Number.isFinite(amountMinor) && currency) {
        rememberPendingPurchase({
          ...checkoutAnalytics,
          amount_minor: amountMinor!,
          currency,
        });
      }
      createdOrderNoRef.current = created.order_no || null;
      return created;
    } catch (error) {
      const recovered = await recoverStartedCheckout();
      if (recovered) return recovered;
      reportPayPalCheckoutError(error, {
        stage: "paypal_checkout_response_invalid",
        entryPoint,
        apiPath: endpoint,
      });
      if (mode === "subscription") {
        console.error("[PayPal][Checkout] subscription_create_failed", { productId, error });
      }
      throw error;
    }
  };

  const captureOrder = async (orderID: string) => {
    const apiPath = "/api/paypal/capture";
    let response: Response;
    try {
      response = await fetch(apiPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order_id: orderID }),
      });
    } catch (error) {
      reportPayPalCheckoutError(error, {
        stage: "paypal_capture_client_failed",
        apiPath,
        responseCode: "network_error",
      });
      throw error;
    }
    try {
      await parseCheckoutResponse(response, apiPath, "paypal_capture_client_failed");
    } catch (error) {
      reportPayPalCheckoutError(error, {
        stage: "paypal_capture_client_failed",
        apiPath,
      });
      throw error;
    }
    attemptIdRef.current = null;
    toast.success(t("success"));
    window.location.assign("/my-orders");
  };

  const createHostedSession = async (): Promise<PayPalHostedSession> => {
    const created = await createSession("paypal_wallet");
    if (!created.approval_url) {
      const error = new PaymentResponseError("PayPal approval URL is missing", {
        stage: "paypal_reference_missing",
        responseCode: "paypal_approval_url_missing",
      });
      reportPayPalCheckoutError(error, {
        stage: "paypal_reference_missing",
        entryPoint: "paypal_wallet",
      });
      throw error;
    }
    trackAnalyticsEvent("CheckoutRedirected", {
      ...analyticsContext,
      product_id: productId,
      payment_method: "paypal",
    });
    return {
      approvalUrl: created.approval_url,
      orderId: created.order_id || created.subscription_id,
      orderNo: created.order_no,
    };
  };

  const createCardOrder = async () => {
    if (mode !== "order") throw new Error("Card Fields are available for one-time orders only");
    const created = await createSession("paypal_card");
    if (!created.order_id) {
      const error = new PaymentResponseError("PayPal order id is missing", {
        stage: "paypal_reference_missing",
        responseCode: "paypal_order_id_missing",
      });
      reportPayPalCheckoutError(error, {
        stage: "paypal_reference_missing",
        entryPoint: "paypal_card",
      });
      throw error;
    }
    return created.order_id;
  };

  const handleError = (error: unknown) => {
    if (isPayPalCancellationError(error)) {
      const checkoutAttemptId = attemptIdRef.current;
      console.info("[PayPal][Checkout] buyer_closed_checkout", {
        attemptId: attemptIdRef.current,
      });
      attemptIdRef.current = undefined as never;
      toast.dismiss(PAYPAL_ERROR_TOAST_ID);
      if (checkoutAttemptId) {
        dispatchCheckoutExitOffer({ checkoutAttemptId, productId, provider: "paypal" });
      } else {
        toast.info(t("cancelled"), { id: PAYPAL_CANCEL_TOAST_ID });
      }
      return;
    }
    if (!attemptIdRef.current) {
      console.warn("[PayPal][Checkout] ignored_sdk_lifecycle_error", {
        mode,
        productId,
        error,
      });
      return;
    }
    const message = error instanceof Error ? error.message : String(error);
    const isCardValidation =
      entryPointRef.current === "paypal_card" &&
      /card.*(?:invalid|incomplete|required)|(?:invalid|incomplete|required).*card/i.test(message);
    if (!isCardValidation) {
      reportPayPalCheckoutError(error, {
        stage: /popup|block/i.test(message)
          ? "paypal_popup_blocked"
          : entryPointRef.current === "paypal_card"
            ? "paypal_card_fields_failed"
            : entryPointRef.current === "paypal_credit"
              ? "paypal_sdk_action_failed"
              : "paypal_client_unexpected_error",
        entryPoint: /popup|block/i.test(message)
          ? "paypal_wallet"
          : entryPointRef.current || "paypal_entry",
      });
    }
    console.error("[PayPal][Checkout] sdk_action_failed", {
      mode,
      productId,
      error,
    });
    toast.error(t("capture_failed"), { id: PAYPAL_ERROR_TOAST_ID });
  };

  const sdkCallbacks: PayPalSdkCallbacks = {
    createOrder: async () => {
      const created = await createSession("paypal_credit");
      if (!created.order_id) {
        const error = new PaymentResponseError("PayPal order id is missing", {
          stage: "paypal_reference_missing",
          responseCode: "paypal_order_id_missing",
        });
        reportPayPalCheckoutError(error, { stage: "paypal_reference_missing" });
        throw error;
      }
      return created.order_id;
    },
    createSubscription: async () => {
      const created = await createSession("paypal_credit");
      if (!created.subscription_id) {
        const error = new PaymentResponseError("subscription_create_failed", {
          stage: "paypal_reference_missing",
          responseCode: "paypal_subscription_id_missing",
        });
        reportPayPalCheckoutError(error, { stage: "paypal_reference_missing" });
        throw error;
      }
      return created.subscription_id;
    },
    onApprove: async (data) => {
      if (mode === "order") {
        await captureOrder(data.orderID);
        return;
      }
      const orderNo = createdOrderNoRef.current;
      if (!orderNo || !data.subscriptionID) {
        const error = new PaymentResponseError("subscription confirmation data is missing", {
          stage: "paypal_reference_missing",
          responseCode: "paypal_subscription_reference_missing",
        });
        reportPayPalCheckoutError(error, { stage: "paypal_reference_missing" });
        throw error;
      }
      window.location.assign(
        `/api/paypal/subscription/confirm?order_no=${encodeURIComponent(orderNo)}&subscription_id=${encodeURIComponent(data.subscriptionID)}`
      );
    },
    onCancel: () => {
      const checkoutAttemptId = attemptIdRef.current;
      attemptIdRef.current = null;
      if (checkoutAttemptId) {
        dispatchCheckoutExitOffer({ checkoutAttemptId, productId, provider: "paypal" });
      } else {
        toast.error(t("cancelled"), { id: PAYPAL_ERROR_TOAST_ID });
      }
    },
    onError: handleError,
  };

  return (
    <PayPalThreeEntryCheckout
      mode={mode}
      copy={copy}
      isAuthenticated={isAuthenticated}
      onRequireLogin={onRequireLogin}
      createHostedSession={createHostedSession}
      createCardOrder={createCardOrder}
      onCardApprove={async ({ orderID }) => captureOrder(orderID)}
      sdkCallbacks={sdkCallbacks}
      variant={variant}
      walletLabel={walletLabel}
      onError={handleError}
    />
  );
}
