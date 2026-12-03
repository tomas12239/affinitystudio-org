"use client";

const AUTH_RETRY_PENDING_KEY = "google_auth_retry_pending_v1";
const AUTH_AUTO_RETRY_ATTEMPT_KEY = "google_auth_auto_retry_attempt_v1";
const AUTH_RETRY_MAX_AGE_MS = 20 * 60 * 1000;
const AUTH_AUTO_RETRY_MAX_AGE_MS = 20 * 60 * 1000;

export type AuthRetryMode = "manual" | "auto";

export type AuthRetryEvent =
  | "AuthErrorViewed"
  | "AuthRetryClicked"
  | "AuthRetryFailed"
  | "AuthRetrySucceeded"
  | "AuthAutoRetryStarted"
  | "AuthAutoRetrySkipped"
  | "AuthAutoRetryFailed"
  | "AuthAutoRetrySucceeded";

type EventProps = Record<string, string | number | boolean | undefined>;

export interface AuthRetryPending {
  pending: boolean;
  mode?: AuthRetryMode;
}

export function trackAuthRetryEvent(
  eventName: AuthRetryEvent,
  props: EventProps = {},
) {
  try {
    const analyticsWindow = window as typeof window & {
      plausible?: ((...args: any[]) => void) & { q?: any[][] };
    };

    analyticsWindow.plausible =
      analyticsWindow.plausible ||
      function (...args: any[]) {
        analyticsWindow.plausible!.q =
          analyticsWindow.plausible!.q || [];
        analyticsWindow.plausible!.q!.push(args);
      };

    analyticsWindow.plausible(eventName, { props });
  } catch {
    // Analytics must never block or break sign-in recovery.
  }
}

export function markAuthRetryPending(mode: AuthRetryMode = "manual") {
  try {
    window.sessionStorage.setItem(
      AUTH_RETRY_PENDING_KEY,
      JSON.stringify({ startedAt: Date.now(), mode }),
    );
  } catch {
    // Some privacy modes disable sessionStorage. Retry must still continue.
  }
}

export function consumeAuthRetryPendingDetails(): AuthRetryPending {
  try {
    const raw = window.sessionStorage.getItem(AUTH_RETRY_PENDING_KEY);
    window.sessionStorage.removeItem(AUTH_RETRY_PENDING_KEY);
    if (!raw) return { pending: false };

    const value = JSON.parse(raw) as {
      startedAt?: unknown;
      mode?: unknown;
    };
    const isPending =
      typeof value.startedAt === "number" &&
      Date.now() - value.startedAt >= 0 &&
      Date.now() - value.startedAt <= AUTH_RETRY_MAX_AGE_MS;

    if (!isPending) return { pending: false };

    return {
      pending: true,
      mode: value.mode === "auto" ? "auto" : "manual",
    };
  } catch {
    return { pending: false };
  }
}

export function canStartAuthAutoRetry(errorCode?: string) {
  const normalizedError = (errorCode || "").toLowerCase();
  if (!normalizedError) return false;
  if (
    ![
      "configuration",
      "oauthcallback",
      "callback",
      "callbackrouteerror",
      "invalidcheck",
    ].includes(normalizedError)
  ) {
    return false;
  }

  try {
    const raw = window.sessionStorage.getItem(AUTH_AUTO_RETRY_ATTEMPT_KEY);
    if (!raw) return true;

    const value = JSON.parse(raw) as { startedAt?: unknown };
    return !(
      typeof value.startedAt === "number" &&
      Date.now() - value.startedAt >= 0 &&
      Date.now() - value.startedAt <= AUTH_AUTO_RETRY_MAX_AGE_MS
    );
  } catch {
    return false;
  }
}

export function markAuthAutoRetryAttempted() {
  try {
    window.sessionStorage.setItem(
      AUTH_AUTO_RETRY_ATTEMPT_KEY,
      JSON.stringify({ startedAt: Date.now() }),
    );
  } catch {
    // If storage is blocked, avoid auto retry loops and leave manual retry.
  }
}
