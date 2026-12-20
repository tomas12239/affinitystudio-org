"use client";

import { signIn } from "@/lib/draft-sign-in";
import { useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";

type OneTapOptions = {
  enabled?: boolean;
  suppressed?: boolean;
};

export default function useOneTapLogin(options: OneTapOptions = {}) {
  const { enabled = true, suppressed = false } = options;
  const { status, update } = useSession();
  const pathname = usePathname();
  const triggeredRef = useRef(false);

  const setDismissCookie = () => {
    const expires = new Date(Date.now() + 24 * 3600 * 1000).toUTCString();
    document.cookie = `onetap_dismissed=1; Path=/; SameSite=Lax; Expires=${expires}`;
  };

  const isDismissed = () =>
    typeof document !== "undefined" &&
    document.cookie.includes("onetap_dismissed=1");

  const isAuthOrCheckoutPath =
    typeof pathname === "string" &&
    /\/auth\/|\/login\/confirm|\/pay-success/.test(pathname);

  useEffect(() => {
    const _otPath = typeof window !== "undefined" ? window.location.pathname : "";
    if (_otPath.includes("/pricing") || _otPath.includes("/my-orders") || _otPath.includes("/pay-success") || _otPath.includes("/checkout")) {
      try { (globalThis as any).google?.accounts?.id?.cancel?.(); } catch {}
      return;
    }
    if (!enabled || suppressed || isAuthOrCheckoutPath) return;
    if (triggeredRef.current || status !== "unauthenticated" || isDismissed()) {
      return;
    }

    const clientId = process.env.NEXT_PUBLIC_AUTH_GOOGLE_ID;
    if (!clientId) return;

    let cancelled = false;

    const handleCredential = async (credential: string) => {
      try {
        const res = await signIn("google-one-tap", {
          credential,
          redirect: false,
        });
        if (res && !res.error) {
          try {
            (globalThis as any).google?.accounts?.id?.cancel?.();
            (globalThis as any).google?.accounts?.id?.disableAutoSelect?.();
          } catch {}
          setDismissCookie();
          await update();
        }
      } catch (err) {
        console.warn("[OneTap] signIn failed:", err);
      }
    };

    const startOneTap = async () => {
      if (triggeredRef.current || cancelled || isDismissed()) return;
      triggeredRef.current = true;
      const start = Date.now();
      while (!cancelled && Date.now() - start < 4000) {
        if ((globalThis as any).google?.accounts?.id) break;
        await new Promise((r) => setTimeout(r, 80));
      }
      if (cancelled) return;
      const gsi = (globalThis as any).google?.accounts?.id;
      if (!gsi) return;

      try {
        gsi.initialize({
          client_id: clientId,
          callback: (response: { credential?: string }) => {
            if (response?.credential) {
              void handleCredential(response.credential);
            }
          },
          auto_select: true,
          cancel_on_tap_outside: true,
          context: "signin",
          itp_support: true,
          use_fedcm_for_prompt: true,
        });
        // FedCM-compliant invocation: omit deprecated PromptMomentNotification
        // status methods (isDisplayed/isNotDisplayed/isDismissedMoment) so GSI
        // does not emit FedCM migration warnings and lets the browser manage cooldown.
        gsi.prompt();
      } catch (err) {
        console.warn("[OneTap] initialize/prompt skipped:", err);
      }
    };

    // On mobile viewports (<768px), Google One Tap covers the bottom 30% of the
    // screen right over the studio prompt textarea. Defer until the user completes
    // a first generation/tool action (`affinity:prompt-onetap`) so the first fold
    // stays completely unobstructed.
    const isMobileViewport =
      typeof window !== "undefined" && window.innerWidth < 768;

    if (isMobileViewport) {
      const onDeferredTrigger = () => {
        void startOneTap();
      };
      window.addEventListener("affinity:prompt-onetap", onDeferredTrigger, {
        once: true,
      });
      return () => {
        cancelled = true;
        window.removeEventListener("affinity:prompt-onetap", onDeferredTrigger);
      };
    }

    void startOneTap();

    return () => {
      cancelled = true;
    };
  }, [enabled, suppressed, isAuthOrCheckoutPath, status, update]);

  // Cancel One Tap immediately when user signs in or opens the Sign Modal
  useEffect(() => {
    if (status === "authenticated" || suppressed) {
      try {
        (globalThis as any).google?.accounts?.id?.cancel?.();
        if (status === "authenticated") {
          (globalThis as any).google?.accounts?.id?.disableAutoSelect?.();
          setDismissCookie();
        }
      } catch {}
    }
  }, [status, suppressed]);
}
