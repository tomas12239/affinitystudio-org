"use client";

export const CHECKOUT_RETURN_KEY = "affinitystudio_checkout_return_v1";
export const CHECKOUT_RETURN_COOLDOWN_KEY = "affinitystudio_checkout_return_shown_v1";
export const CHECKOUT_RETURN_TTL = 24 * 60 * 60 * 1000;

export type CheckoutReturn = {
  sessionId: string;
  source: string;
  createdAt: number;
};

export function checkoutCancelUrl() {
  const url = new URL(window.location.href);
  url.searchParams.set("checkout_return", "cancel");
  return url.toString();
}

export function clearCheckoutReturn() {
  try { sessionStorage.removeItem(CHECKOUT_RETURN_KEY); } catch { /* Storage can be disabled. */ }
}

export function readCheckoutReturn(): CheckoutReturn | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(CHECKOUT_RETURN_KEY) || "null");
    if (!value || typeof value.sessionId !== "string" || !value.sessionId.startsWith("cs_") ||
      typeof value.source !== "string" || !value.source.startsWith("/") || value.source.startsWith("//") ||
      typeof value.createdAt !== "number" || value.createdAt > Date.now() ||
      Date.now() - value.createdAt > CHECKOUT_RETURN_TTL) {
      clearCheckoutReturn();
      return null;
    }
    return value;
  } catch { return null; }
}

// Called only after a checkout was created, immediately before leaving this page.
export function redirectToCheckout(url: string, sessionId?: string) {
  clearCheckoutReturn();
  if (sessionId) {
    const source = new URL(window.location.href);
    source.searchParams.delete("checkout_return");
    if (source.searchParams.get("from") === "checkout" && source.searchParams.get("status") === "cancel") {
      source.searchParams.delete("from");
      source.searchParams.delete("status");
    }
    try {
      sessionStorage.setItem(CHECKOUT_RETURN_KEY, JSON.stringify({
        sessionId,
        source: source.pathname + source.search + source.hash,
        createdAt: Date.now(),
      } satisfies CheckoutReturn));
    } catch { /* A blocked storage API must not prevent payment. */ }
  }
  try { window.location.assign(url); }
  catch (error) { clearCheckoutReturn(); throw error; }
}
