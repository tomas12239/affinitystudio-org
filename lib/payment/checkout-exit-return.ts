export const CHECKOUT_EXIT_SOURCE = "checkout";

// Keep only providers owned by the project. Add future providers here once and
// give them cancellation and restart adapters; never branch the modal UI.
export const CHECKOUT_EXIT_PROVIDERS = [
  "stripe",
  "dodo",
  "clink",
  "paypal",
  "whop",
] as const;

export const CHECKOUT_EXIT_EVENT = "checkout-exit-offer";
const CHECKOUT_EXIT_PENDING_KEY = "checkout_exit_pending";
const CHECKOUT_EXIT_MAX_AGE_MS = 30 * 60 * 1000;

export type CheckoutExitProvider = (typeof CHECKOUT_EXIT_PROVIDERS)[number];
export type CheckoutExitCandidate = {
  checkoutAttemptId: string;
  productId: string;
  provider: CheckoutExitProvider;
  issuedAt: number;
};

export function isCheckoutExitProvider(value: unknown): value is CheckoutExitProvider {
  return (
    typeof value === "string" &&
    CHECKOUT_EXIT_PROVIDERS.includes(value as CheckoutExitProvider)
  );
}

export function createProviderCheckoutAttemptId(provider: CheckoutExitProvider) {
  const suffix = globalThis.crypto?.randomUUID?.()
    || `${Date.now().toString(36)}_${Math.random().toString(36).slice(2)}`;
  return `${provider}_${suffix}`;
}

type LegacyCheckoutExitCandidate = Omit<CheckoutExitCandidate, "issuedAt">;

function sameCandidate(a: LegacyCheckoutExitCandidate, b: LegacyCheckoutExitCandidate) {
  return a.checkoutAttemptId === b.checkoutAttemptId &&
    a.productId === b.productId && a.provider === b.provider;
}

function readRememberedCandidate() {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(CHECKOUT_EXIT_PENDING_KEY);
    return raw ? JSON.parse(raw) as CheckoutExitCandidate : null;
  } catch {
    return null;
  }
}

export function buildCheckoutExitReturnUrl(input: {
  currentUrl: string;
  candidate: CheckoutExitCandidate;
} | ({ currentUrl: string } & LegacyCheckoutExitCandidate)) {
  const candidate = "candidate" in input
    ? input.candidate
    : { checkoutAttemptId: input.checkoutAttemptId, productId: input.productId, provider: input.provider, issuedAt: Date.now() };
  rememberCheckoutExitCandidate(candidate);
  const url = new URL(input.currentUrl);
  url.searchParams.set("from", CHECKOUT_EXIT_SOURCE);
  url.searchParams.set("status", "cancel");
  url.searchParams.set("checkout_attempt_id", candidate.checkoutAttemptId);
  url.searchParams.set("product_id", candidate.productId);
  url.searchParams.set("payment_provider", candidate.provider);
  url.searchParams.set("checkout_issued_at", String(candidate.issuedAt));
  return url.toString();
}

export function prepareCheckoutExitReturn({
  currentUrl,
  productId,
  provider,
}: {
  currentUrl: string;
  productId: string;
  provider: CheckoutExitProvider;
}) {
  const candidate: CheckoutExitCandidate = {
    checkoutAttemptId: createProviderCheckoutAttemptId(provider),
    productId,
    provider,
    issuedAt: Date.now(),
  };
  rememberCheckoutExitCandidate(candidate);
  return {
    candidate,
    cancelUrl: buildCheckoutExitReturnUrl({ currentUrl, candidate }),
  };
}

export function parseCheckoutExitReturn(search: string) {
  const params = new URLSearchParams(search);
  if (params.get("from") !== CHECKOUT_EXIT_SOURCE || params.get("status") !== "cancel") {
    return null;
  }
  const checkoutAttemptId = params.get("checkout_attempt_id") || "";
  const productId = params.get("product_id") || "";
  const provider = params.get("payment_provider");
  const issuedAt = Number(params.get("checkout_issued_at"));
  if (
    !checkoutAttemptId ||
    !productId ||
    !isCheckoutExitProvider(provider) ||
    !Number.isSafeInteger(issuedAt) ||
    issuedAt <= 0 ||
    Date.now() - issuedAt < 0 ||
    Date.now() - issuedAt > CHECKOUT_EXIT_MAX_AGE_MS
  ) {
    return null;
  }
  return { checkoutAttemptId, productId, provider, issuedAt } satisfies CheckoutExitCandidate;
}

export function dispatchCheckoutExitOffer(detail: CheckoutExitCandidate | LegacyCheckoutExitCandidate) {
  if (typeof window === "undefined") return;
  const remembered = readRememberedCandidate();
  const candidate = "issuedAt" in detail
    ? detail
    : remembered && sameCandidate(remembered, detail) ? remembered : null;
  if (!candidate) return;
  window.dispatchEvent(new CustomEvent(CHECKOUT_EXIT_EVENT, { detail: candidate }));
}

export function rememberCheckoutExitCandidate(detail: CheckoutExitCandidate | LegacyCheckoutExitCandidate) {
  if (typeof window === "undefined") return;
  try {
    const remembered = readRememberedCandidate();
    const candidate = "issuedAt" in detail
      ? detail
      : remembered && sameCandidate(remembered, detail)
        ? remembered
        : { ...detail, issuedAt: Date.now() };
    sessionStorage.setItem(CHECKOUT_EXIT_PENDING_KEY, JSON.stringify(candidate));
  } catch {}
}

export function consumeCheckoutExitCandidate(expected?: CheckoutExitCandidate) {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(CHECKOUT_EXIT_PENDING_KEY);
    sessionStorage.removeItem(CHECKOUT_EXIT_PENDING_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<CheckoutExitCandidate>;
    if (
      !value.checkoutAttemptId ||
      !value.productId ||
      !isCheckoutExitProvider(value.provider) ||
      typeof value.issuedAt !== "number" ||
      Date.now() - value.issuedAt < 0 ||
      Date.now() - value.issuedAt > CHECKOUT_EXIT_MAX_AGE_MS
    ) return null;
    const candidate = value as CheckoutExitCandidate;
    if (expected && (
      candidate.checkoutAttemptId !== expected.checkoutAttemptId ||
      candidate.productId !== expected.productId ||
      candidate.provider !== expected.provider ||
      candidate.issuedAt !== expected.issuedAt
    )) return null;
    return candidate;
  } catch {
    return null;
  }
}
