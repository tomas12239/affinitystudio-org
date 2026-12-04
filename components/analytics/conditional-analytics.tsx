"use client";

import Script from "next/script";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";

import {
  consumeAuthRetryPendingDetails,
  trackAuthRetryEvent,
} from "@/lib/auth-retry-analytics";

interface ConditionalAnalyticsProps {
  canUseAnalytics: boolean;
  canUseMarketing: boolean;
}

const DEFAULT_GA4_MEASUREMENT_ID = "G-TMQ61JC27P";

export default function ConditionalAnalytics({
  canUseAnalytics,
  canUseMarketing,
}: ConditionalAnalyticsProps) {
  const googleAnalyticsId =
    process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS_ID || DEFAULT_GA4_MEASUREMENT_ID;
  const pathname = usePathname();
  const { status } = useSession();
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

    if ((window as any).gtag) {
      (window as any).gtag("consent", "update", {
        analytics_storage: canUseAnalytics ? "granted" : "denied",
        ad_storage: canUseMarketing ? "granted" : "denied",
        ad_user_data: canUseMarketing ? "granted" : "denied",
        ad_personalization: canUseMarketing ? "granted" : "denied",
      });
    }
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
