"use client";

import Script from "next/script";
import { VideoPromptOptimizerPlausible } from "@/components/analytics/video-prompt-optimizer-plausible";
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
    process.env.NEXT_PUBLIC_GOOGLE_ANALYTICS_ID || "G-4GM0S3QCM7";
  const pathname = usePathname();
  const { status } = useSession();
  const { user } = useAppContext();
  const identifiedUserRef = useRef<string | null>(null);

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

  useEffect(() => {
    if (!canUseAnalytics) {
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

  return (
    <>
      <VideoPromptOptimizerPlausible enabled={canUseAnalytics} />
      <Script
        src={`https://www.googletagmanager.com/gtag/js?id=${googleAnalyticsId}`}
        strategy="afterInteractive"
        async
      />
      <Script id="ga-init" strategy="afterInteractive">
        {`
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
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
            anonymize_ip: true,
            allow_google_signals: false,
            allow_ad_personalization_signals: false
          });
        `}
      </Script>

      {canUseAnalytics && (
        <>
          <Script
            src="https://plausible-production-dc2b.up.railway.app/js/pa-5Ju0FV0Z5QzGw2RJmEO-R.js"
            strategy="lazyOnload"
          />
          <Script id="plausible-init" strategy="lazyOnload">
            {`
              window.plausible = window.plausible || function() {
                (window.plausible.q = window.plausible.q || []).push(arguments);
              };
              window.plausible.init = window.plausible.init || function(options) {
                window.plausible.o = options || {};
              };
              window.plausible.init();
            `}
          </Script>
        </>
      )}
    </>
  );
}
