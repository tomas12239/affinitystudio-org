"use client";

import { collectDeviceInfo } from "@/lib/device-info";

export type PaymentProvider = "stripe" | "paypal" | "whop";

export type PaymentEntryPoint =
  | "stripe_card"
  | "paypal_wallet"
  | "paypal_card"
  | "paypal_credit"
  | "paypal_sdk"
  | "paypal_entry"
  | "whop_button";

export type PaymentErrorStage =
  | "stripe_checkout_api_failed"
  | "stripe_checkout_response_invalid"
  | "stripe_js_load_failed"
  | "stripe_redirect_failed"
  | "stripe_client_unexpected_error"
  | "paypal_checkout_api_failed"
  | "paypal_checkout_response_invalid"
  | "paypal_reference_missing"
  | "paypal_popup_blocked"
  | "paypal_sdk_action_failed"
  | "paypal_card_fields_failed"
  | "paypal_capture_client_failed"
  | "paypal_client_unexpected_error"
  | "whop_checkout_failed";

export interface PaymentErrorPayload {
  checkoutAttemptId?: string;
  provider: PaymentProvider;
  entryPoint?: PaymentEntryPoint;
  stage: PaymentErrorStage;
  error?: unknown;
  errorCode?: string;
  httpStatus?: number;
  apiPath?: string;
  requestId?: string;
  responseCode?: string | number;
  orderNo?: string;
  productId?: string;
  metadata?: Record<string, unknown>;
}

export type PaymentErrorContext = Pick<
  PaymentErrorPayload,
  "stage" | "errorCode" | "httpStatus" | "apiPath" | "requestId" | "responseCode"
>;

export class PaymentResponseError extends Error {
  readonly paymentContext: PaymentErrorContext;

  constructor(message: string, paymentContext: PaymentErrorContext, cause?: unknown) {
    super(message);
    this.name = "PaymentResponseError";
    this.paymentContext = paymentContext;
    if (cause !== undefined) {
      (this as Error & { cause?: unknown }).cause = cause;
    }
  }
}

const reportedErrors = new WeakSet<object>();

function createId(prefix: string) {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

export function createCheckoutAttemptId(provider: PaymentProvider) {
  return createId(provider);
}

export function getPaymentRequestId(response?: Response) {
  if (!response) return undefined;
  return (
    response.headers.get("x-request-id") ||
    response.headers.get("x-correlation-id") ||
    response.headers.get("cf-ray") ||
    undefined
  );
}

export function getPaymentErrorContext(error: unknown): Partial<PaymentErrorContext> {
  if (error instanceof PaymentResponseError) {
    return error.paymentContext;
  }
  return {};
}

export function wasPaymentErrorReported(error: unknown) {
  return typeof error === "object" && error !== null && reportedErrors.has(error);
}

function normalizeError(error: unknown) {
  if (error instanceof Error) {
    const value = error as Error & { code?: unknown };
    return {
      error_type: value.name || "Error",
      error_code: value.code === undefined ? undefined : String(value.code),
      error_message: value.message || String(error),
      error_stack: value.stack,
    };
  }

  if (error && typeof error === "object") {
    const value = error as Record<string, unknown>;
    return {
      error_type: typeof value.name === "string" ? value.name : "UnknownError",
      error_code: value.code === undefined ? undefined : String(value.code),
      error_message:
        typeof value.message === "string" ? value.message : "Unknown payment error",
      error_stack: typeof value.stack === "string" ? value.stack : undefined,
    };
  }

  return {
    error_type: typeof error,
    error_code: undefined,
    error_message: error === undefined ? "Unknown payment error" : String(error),
    error_stack: undefined,
  };
}

function getConnectionType() {
  if (typeof navigator === "undefined") return undefined;
  const connection = (navigator as Navigator & {
    connection?: { effectiveType?: string };
  }).connection;
  return connection?.effectiveType;
}

export function reportPaymentError(payload: PaymentErrorPayload): void {
  if (typeof window === "undefined") return;

  if (typeof payload.error === "object" && payload.error !== null) {
    reportedErrors.add(payload.error);
  }

  try {
    const error = normalizeError(payload.error);
    const device = collectDeviceInfo();
    const body = {
      client_error_id: createId("payment_error"),
      checkout_attempt_id: payload.checkoutAttemptId,
      occurred_at: new Date().toISOString(),
      provider: payload.provider,
      entry_point: payload.entryPoint,
      stage: payload.stage,
      error_type: error.error_type,
      error_code: payload.errorCode || error.error_code,
      error_message: error.error_message,
      error_stack: error.error_stack,
      http_status: payload.httpStatus,
      api_path: payload.apiPath,
      request_id: payload.requestId,
      response_code:
        payload.responseCode === undefined ? undefined : String(payload.responseCode),
      order_no: payload.orderNo,
      product_id: payload.productId,
      page_path: window.location.pathname,
      locale: document.documentElement.lang || undefined,
      device_type: device.device_type,
      operating_system: device.device_os,
      browser: device.device_browser,
      device_model: device.device_model,
      screen_resolution: device.screen_resolution,
      release_sha:
        process.env.NEXT_PUBLIC_COMMIT_SHA ||
        process.env.NEXT_PUBLIC_CF_PAGES_COMMIT_SHA ||
        undefined,
      metadata: {
        ...payload.metadata,
        online: navigator.onLine,
        viewport: `${window.innerWidth}x${window.innerHeight}`,
        connection_type: getConnectionType(),
      },
    };

    void fetch("/api/payment-diagnostics", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
    }).catch(() => undefined);
  } catch {
    // Diagnostics must never affect checkout or show another user-facing error.
  }
}
