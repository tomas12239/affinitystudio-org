"use client";

import { collectDeviceInfo } from "@/lib/device-info";
import { trackClarityEvent } from "@/lib/clarity-analytics";

export type AnalyticsValue = string | number | boolean;
export type AnalyticsProps = Record<
  string,
  AnalyticsValue | null | undefined
>;

export type PricingSurface =
  | "modal"
  | "homepage_pricing_section"
  | "pricing_page";

export type CheckoutAnalyticsContext = {
  source?: string;
  reason?: string;
  page_path?: string;
  tool?: string;
  pricing_surface?: PricingSurface;
  modal_variant?: string;
  device_type?: string;
  locale?: string;
  pricing_group?: string;
  product_id?: string;
  payment_method?: string;
};

type PlausibleOptions = {
  props?: Record<string, AnalyticsValue>;
  revenue?: { currency: string; amount: number };
  interactive?: boolean;
};

declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
    plausible?: {
      (...args: [string, PlausibleOptions?]): void;
      q?: unknown[][];
    };
  }
}

const PURCHASE_STORAGE_KEY = "producer_ai_pending_purchase";
const AUTH_SOURCE_COOKIE = "producer_ai_pending_auth_source";
const SIGNUP_TRACKED_PREFIX = "producer_ai_signup_tracked_";

function safeClarityToken(value: unknown, fallback = "unknown") {
  if (
    typeof value !== "string" &&
    typeof value !== "number" &&
    typeof value !== "boolean"
  ) {
    return fallback;
  }
  return (
    String(value)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 100) || fallback
  );
}

function safeGenerationId(value: unknown) {
  if (typeof value !== "string") return undefined;
  const id = value.trim();
  return /^[a-zA-Z0-9_-]{1,128}$/.test(id) ? id : undefined;
}

function bridgeCanonicalClarityEvent(name: string, props: AnalyticsProps) {
  const commonTags = {
    generatorType: safeClarityToken(props.tool),
    mode: safeClarityToken(props.mode),
    model: safeClarityToken(props.model),
    outputCount:
      typeof props.output_count === "number" ? props.output_count : undefined,
  };
  const generationId = safeGenerationId(props.generation_id);
  const errorCode = safeClarityToken(props.error_code);

  if (name === "SignUpCompleted") {
    trackClarityEvent(
      "signup_completed",
      {
        signupMethod: safeClarityToken(props.provider),
        entryPoint: safeClarityToken(props.source),
      },
      { prioritizeRecording: true },
    );
    return;
  }

  if (name === "GenerationStarted") {
    trackClarityEvent(
      "generation_started",
      commonTags,
      { prioritizeRecording: true },
    );
    return;
  }

  if (
    name === "InsufficientCredits" ||
    (name === "GenerationFailed" && errorCode === "insufficient_credits")
  ) {
    trackClarityEvent("insufficient_credits", {
      ...commonTags,
      generationId,
      creditTier: safeClarityToken(props.credit_tier),
    });
    return;
  }

  if (name === "GenerationCompleted") {
    trackClarityEvent("generation_succeeded", {
      ...commonTags,
      generationId,
      completedCount:
        typeof props.completed_count === "number"
          ? props.completed_count
          : undefined,
      deliveryType: safeClarityToken(props.delivery_type),
      providerFamily: safeClarityToken(
        props.stock_provider || props.provider,
      ),
    });
    return;
  }

  if (name === "GenerationFailed") {
    trackClarityEvent(
      "generation_failed",
      {
        ...commonTags,
        generationId,
        errorCode,
      },
      { prioritizeRecording: true },
    );
  }
}

function cleanProps(props: AnalyticsProps = {}) {
  const cleaned: Record<string, AnalyticsValue> = {};
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === "") continue;
    cleaned[key] =
      typeof value === "string" ? value.slice(0, 200) : value;
  }
  return cleaned;
}

function getBrowserContext(): AnalyticsProps {
  if (typeof window === "undefined") return {};
  const device = collectDeviceInfo();
  return {
    page_path: window.location.pathname,
    locale: document.documentElement.lang || undefined,
    device_type: device.device_type,
  };
}

function toGa4EventName(name: string): string {
  const aliases: Record<string, string> = {
    SignUpCompleted: "sign_up",
    BeginCheckout: "begin_checkout",
    PurchaseCompleted: "purchase",
    GenerationStarted: "generation_started",
    GenerationCompleted: "generation_completed",
    GenerationFailed: "generation_failed",
    InsufficientCredits: "insufficient_credits",
  };
  if (aliases[name]) return aliases[name];
  return name
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^a-zA-Z0-9_]+/g, "_")
    .toLowerCase()
    .slice(0, 40);
}

export function trackAnalyticsEvent(
  name: string,
  props: AnalyticsProps = {},
  revenue?: { currency: string; amount: number },
) {
  if (typeof window === "undefined") return;

  bridgeCanonicalClarityEvent(name, props);

  const mergedProps = cleanProps({ ...getBrowserContext(), ...props });

  if (typeof window.gtag === "function") {
    const gaParams: Record<string, AnalyticsValue> = { ...mergedProps };
    if (revenue && typeof revenue.amount === "number") {
      gaParams.currency = revenue.currency || "USD";
      gaParams.value = revenue.amount;
    }
    window.gtag("event", toGa4EventName(name), gaParams);
  }

  if (typeof window.plausible === "function") {
    window.plausible(name, {
      props: mergedProps,
      revenue,
      interactive: true,
    });
  }
}

export type ShareAnalyticsEvent =
  | "share_action_viewed"
  | "download_completed"
  | "share_nudge_viewed"
  | "share_nudge_clicked"
  | "share_nudge_dismissed"
  | "share_dialog_opened"
  | "share_dialog_closed"
  | "share_link_created"
  | "share_link_create_failed"
  | "share_message_edited"
  | "share_channel_clicked"
  | "share_channel_opened"
  | "share_link_copied"
  | "share_native_sheet_completed"
  | "share_native_sheet_cancelled"
  | "shared_page_viewed"
  | "create_your_version_clicked"
  | "share_start_from_scratch_clicked";

export function trackShareAnalyticsEvent(
  name: ShareAnalyticsEvent,
  props: AnalyticsProps = {},
) {
  const device = collectDeviceInfo();
  trackAnalyticsEvent(name, {
    deviceType: device.device_type,
    deviceOs: device.device_os,
    deviceBrowser: device.device_browser,
    deviceModel: device.device_model,
    screenResolution: device.screen_resolution,
    ...props,
  });
}

function cleanSource(source: string) {
  return source
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "_")
    .slice(0, 100);
}

export function inferPricingSource() {
  if (typeof document === "undefined") return "unknown";
  const active = document.activeElement as HTMLElement | null;
  const trigger = active?.closest<HTMLElement>(
    "[data-analytics-source],button,a,[role='button']",
  );
  const raw =
    trigger?.dataset.analyticsSource ||
    trigger?.id ||
    trigger?.getAttribute("aria-label") ||
    trigger?.textContent ||
    "unknown";
  return cleanSource(raw) || "unknown";
}

export function rememberAuthSource(source: string) {
  if (typeof document === "undefined") return;
  const cleaned = cleanSource(source);
  if (!cleaned) return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${AUTH_SOURCE_COOKIE}=${encodeURIComponent(
    cleaned,
  )}; Path=/; Max-Age=1800; SameSite=Lax${secure}`;
}

export function getRememberedAuthSource() {
  if (typeof document === "undefined") return "unknown";
  const prefix = `${AUTH_SOURCE_COOKIE}=`;
  const raw = document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(prefix))
    ?.slice(prefix.length);
  try {
    return raw ? decodeURIComponent(raw) : "unknown";
  } catch {
    return "unknown";
  }
}

export function trackSignUpCompletedOnce(user: {
  uuid?: string;
  created_at?: string;
  signin_provider?: string;
  credits?: { free_credits?: number; left_credits?: number };
}) {
  if (typeof window === "undefined" || !user.uuid || !user.created_at) return;
  const createdAt = Date.parse(user.created_at);
  if (!Number.isFinite(createdAt) || Date.now() - createdAt > 30 * 60 * 1000) {
    return;
  }

  const storageKey = `${SIGNUP_TRACKED_PREFIX}${user.uuid}`;
  try {
    if (window.localStorage.getItem(storageKey) === "1") return;
    window.localStorage.setItem(storageKey, "1");
  } catch {
    // Plausible unique conversions still limit most duplicate impact.
  }

  trackAnalyticsEvent("SignUpCompleted", {
    source: getRememberedAuthSource(),
    provider: user.signin_provider || "unknown",
    trial_credits:
      user.credits?.free_credits ?? user.credits?.left_credits ?? 0,
  });
}

export function getPricingSurface(pathname?: string): PricingSurface {
  const path =
    pathname || (typeof window !== "undefined" ? window.location.pathname : "");
  return /\/pricing\/?$/.test(path)
    ? "pricing_page"
    : "homepage_pricing_section";
}

export function createCheckoutAnalyticsContext(
  input: CheckoutAnalyticsContext,
): CheckoutAnalyticsContext {
  return cleanProps({
    ...getBrowserContext(),
    ...input,
  }) as CheckoutAnalyticsContext;
}

export type PendingPurchase = CheckoutAnalyticsContext & {
  amount_minor: number;
  currency: string;
};

export function rememberPendingPurchase(purchase: PendingPurchase) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      PURCHASE_STORAGE_KEY,
      JSON.stringify({
        ...purchase,
        stored_at: Date.now(),
      }),
    );
  } catch {
    // Analytics must never interrupt checkout.
  }
}

export function trackPendingPurchaseFromReturn() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (url.searchParams.get("payment_success") !== "true") return;

  try {
    const raw = window.sessionStorage.getItem(PURCHASE_STORAGE_KEY);
    if (!raw) return;
    const purchase = JSON.parse(raw) as PendingPurchase & { stored_at?: number };
    if (
      !Number.isFinite(purchase.amount_minor) ||
      !purchase.currency ||
      (purchase.stored_at &&
        Date.now() - purchase.stored_at > 24 * 60 * 60 * 1000)
    ) {
      return;
    }

    trackAnalyticsEvent(
      "Purchase",
      {
        source: purchase.source,
        reason: purchase.reason,
        tool: purchase.tool,
        pricing_surface: purchase.pricing_surface,
        modal_variant: purchase.modal_variant,
        pricing_group: purchase.pricing_group,
        product_id: purchase.product_id,
        payment_method: purchase.payment_method,
      },
      {
        currency: purchase.currency.toUpperCase(),
        amount: purchase.amount_minor / 100,
      },
    );
  } catch {
    // Ignore malformed or unavailable storage.
  } finally {
    window.sessionStorage.removeItem(PURCHASE_STORAGE_KEY);
    url.searchParams.delete("payment_success");
    url.searchParams.delete("amount");
    url.searchParams.delete("currency");
    window.history.replaceState(
      {},
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
  }
}
