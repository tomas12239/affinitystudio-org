"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, LoaderCircle, RefreshCw } from "lucide-react";
import { signIn } from "@/lib/draft-sign-in";
import {
  canStartAuthAutoRetry,
  consumeAuthRetryPendingDetails,
  markAuthAutoRetryAttempted,
  markAuthRetryPending,
  trackAuthRetryEvent,
} from "@/lib/auth-retry-analytics";

interface AuthErrorActionsProps {
  errorCode?: string;
  retryLabel: string;
  retryingLabel: string;
  backHomeLabel: string;
}

const AUTO_RETRY_DELAY_MS = 1000;

export default function AuthErrorActions({
  errorCode,
  retryLabel,
  retryingLabel,
  backHomeLabel,
}: AuthErrorActionsProps) {
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    const props = {
      ...(errorCode ? { error_code: errorCode } : {}),
      provider: "google",
    };
    const pendingRetry = consumeAuthRetryPendingDetails();
    if (pendingRetry.pending) {
      trackAuthRetryEvent(
        pendingRetry.mode === "auto" ? "AuthAutoRetryFailed" : "AuthRetryFailed",
        props,
      );
      return;
    }

    trackAuthRetryEvent("AuthErrorViewed", props);

    if (!canStartAuthAutoRetry(errorCode)) {
      if (errorCode?.toLowerCase() === "configuration") {
        trackAuthRetryEvent("AuthAutoRetrySkipped", {
          ...props,
          reason: "already_attempted",
        });
      }
      return;
    }

    markAuthAutoRetryAttempted();
    markAuthRetryPending("auto");
    setRetrying(true);
    trackAuthRetryEvent("AuthAutoRetryStarted", props);

    const retryTimer = window.setTimeout(() => {
      void signIn("google", { callbackUrl: "/" }).finally(() => {
        setRetrying(false);
      });
    }, AUTO_RETRY_DELAY_MS);

    return () => window.clearTimeout(retryTimer);
  }, [errorCode]);

  const retryGoogle = async () => {
    if (retrying) return;
    setRetrying(true);
    markAuthRetryPending("manual");
    trackAuthRetryEvent("AuthRetryClicked", {
      ...(errorCode ? { error_code: errorCode } : {}),
      provider: "google",
    });
    try {
      await signIn("google", { callbackUrl: "/" });
    } catch {
      setRetrying(false);
    }
  };

  return (
    <div className="grid w-full gap-3 sm:grid-cols-2">
      <button
        type="button"
        onClick={retryGoogle}
        disabled={retrying}
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-300 px-4 py-3 text-sm font-bold text-[#04110c] transition hover:bg-emerald-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07110d] disabled:cursor-wait disabled:opacity-70"
      >
        {retrying ? (
          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
        ) : (
          <RefreshCw className="size-4" aria-hidden="true" />
        )}
        <span>{retrying ? retryingLabel : retryLabel}</span>
      </button>

      <a
        href="/"
        className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 text-sm font-bold text-white transition hover:border-emerald-200/35 hover:bg-emerald-200/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07110d]"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        <span>{backHomeLabel}</span>
      </a>
    </div>
  );
}
