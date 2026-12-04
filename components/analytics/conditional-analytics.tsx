"use client";

import Script from "next/script";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";

import { useAppContext } from "@/contexts/app";
import {
  identifyClarityUser,
  initializeClarity,
  setClarityConsent,
} from "@/lib/clarity-analytics";
import {
  consumeAuthRetryPendingDetails,
  trackAuthRetryEvent,
} from "@/lib/auth-retry-analytics";

interface ConditionalAnalyticsProps {
  canUseAnalytics: boolean;
  canUseMarketing: boolean;
}

const DEFAULT_GA4_MEASUREMENT_ID = "G-TMQ61JC27P";

const CLARITY_PROJECT_ID =
  process.env.NEXT_PUBLIC_MICROSOFT_ANALYTICS_ID || "";

function getCreditTier(credits: number, isPaid: boolean) {
  if (isPaid) return "paid";
  if (credits <= 0) return "0";
  if (credits <= 25) return "1-25";
  if (credits <= 60) return "26-60";
  return "60+";
}

export default function ConditionalAnalytics({
  canUseAnalytics,
  canUseMarketing,
}: ConditionalAnalyticsProps) {
  const googleAnalyticsId =
    process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS_ID || DEFAULT_GA4_MEASUREMENT_ID;
  const pathname = usePathname();
  const { status } = useSession();
  const { user } = useAppContext();
  const identifiedUserRef = useRef<string | null>(null);
  const lastTrackedPathRef = useRef<string | null>(null);

  useEffect(() => {
    if (status !== "authenticated") return;
    const retry = consumeAuthRetryPendingDetails();
    if (!retry.pending) return;
    trackAuthRetryEvent(
      retry.mode === "auto" ? "AuthAutoRetrySucceeded" : "AuthRetrySucceeded",
      { provider: "google" },
    );
  }, [status]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const cancelClarityInit = initializeClarity(CLARITY_PROJECT_ID);

    if ((window as any).gtag) {
      (window as any).gtag("consent", "update", {
        analytics_storage: canUseAnalytics ? "granted" : "denied",
        ad_storage: canUseMarketing ? "granted" : "denied",
        ad_user_data: canUseMarketing ? "granted" : "denied",
        ad_personalization: canUseMarketing ? "granted" : "denied",
      });
    }

    setClarityConsent({
      analytics: canUseAnalytics,
      marketing: canUseMarketing,
    });

    return cancelClarityInit;
  }, [canUseAnalytics, canUseMarketing]);

  // Emit SPA route transitions to GA4 without duplicating the initial page_view
  useEffect(() => {
    if (typeof window === "undefined" || !pathname || !googleAnalyticsId) return;
    if (lastTrackedPathRef.current === null) {
      lastTrackedPathRef.current = pathname;
      return;
    }
    if (lastTrackedPathRef.current === pathname) return;
    lastTrackedPathRef.current = pathname;

    if (canUseAnalytics && typeof (window as any).gtag === "function") {
      (window as any).gtag("event", "page_view", {
        page_title: document.title,
        page_location: window.location.href,
        page_path: pathname,
      });
    }
  }, [canUseAnalytics, googleAnalyticsId, pathname]);

  useEffect(() => {
    if (!canUseAnalytics || !CLARITY_PROJECT_ID) {
      identifiedUserRef.current = null;
      return;
    }
    if (status === "loading") return;

    const authenticatedUuid = status === "authenticated" ? user?.uuid : null;
    if (!authenticatedUuid) {
      if (identifiedUserRef.current) {
        setClarityConsent({ analytics: false, marketing: false });
        setClarityConsent({
          analytics: canUseAnalytics,
          marketing: canUseMarketing,
        });
        identifiedUserRef.current = null;
      }
      return;
    }

    if (
      identifiedUserRef.current &&
      identifiedUserRef.current !== authenticatedUuid
    ) {
      setClarityConsent({ analytics: false, marketing: false });
      setClarityConsent({
        analytics: canUseAnalytics,
        marketing: canUseMarketing,
      });
    }

    const credits = user?.credits?.left_credits ?? 0;
    const isPaid = Boolean(
      user?.credits?.is_recharged || user?.credits?.is_pro,
    );
    identifyClarityUser({
      userUuid: authenticatedUuid,
      pageId: pathname || "/",
      tags: {
        userType: isPaid ? "paid" : "free",
        creditTier: getCreditTier(credits, isPaid),
      },
    });
    identifiedUserRef.current = authenticatedUuid;
  }, [canUseAnalytics, canUseMarketing, pathname, status, user]);

  if (!googleAnalyticsId) return null;

  return (
    <>
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${googleAnalyticsId}`}
        strategy="afterInteractive"
        async
      />
      <Script id="ga-init" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          window.gtag = gtag;
          gtag('consent', 'default', {
            'analytics_storage': '${canUseAnalytics ? "granted" : "denied"}',
            'ad_storage': '${canUseMarketing ? "granted" : "denied"}',
            'ad_user_data': '${canUseMarketing ? "granted" : "denied"}',
            'ad_personalization': '${canUseMarketing ? "granted" : "denied"}'
          });
          gtag('js', new Date());
          gtag('config', '${googleAnalyticsId}', {
            page_title: document.title,
            page_location: window.location.href,
            page_path: window.location.pathname,
            anonymize_ip: true,
            allow_google_signals: false,
            allow_ad_personalization_signals: false
          });
        `}
      </Script>
    </>
  );
}
