"use client";
import { AnnualUpsellProvider, useAnnualCampaignState } from "@/components/subscription/annual-upsell";
import { annualPromotionBlocked } from "@/components/subscription/annual-promotion-priority";
import CheckoutLanguageCapture from "@/components/analytics/checkout-language-capture";

import { ensureTrialDeviceCookie } from "@/lib/trial-device-client";
import { captureFirstTouchAttribution } from "@/lib/first-touch-attribution";
import { reportBrandMigrationArrival } from "@/lib/brand-migration-client";

import { ReactNode, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import CookieConsentBanner from "@/components/cookie/cookie-consent";
import ConditionalAnalytics from "@/components/analytics/conditional-analytics";
import LanguageSwitcherPrompt from "@/components/locale/language-switcher-prompt";
import { useCookieConsent } from "@/hooks/useCookieConsent";
import { useEffect } from "react";
import { useLocale } from "next-intl";
import { CacheKey } from "@/services/constant";
import CheckoutExitOffer from "@/components/pricing/checkout-exit-offer";

const EnterpriseUnlimitedEntrySequence = dynamic(
  () => import("@/components/sign/enterprise-unlimited-entry-sequence"),
  { ssr: false },
);

const PROMOTION_DEFER_MS = 8_000;

interface ClientLayoutProps {
  children: ReactNode;
  isEuropeanCountry?: boolean; // 是否为欧洲国家，决定是否展示 Cookie 弹窗
}

function ClientLayoutContent({
  children, 
  isEuropeanCountry = false // 默认不展示，仅欧洲国家才展示
}: ClientLayoutProps) {
  useEffect(() => {
    void ensureTrialDeviceCookie();
  }, []);
  const {
    hasConsent,
    canUseAnalytics,
    canUseMarketing,
    acceptAll,
    declineAll,
  } = useCookieConsent();
  const currentLocale = useLocale();
  const annual = useAnnualCampaignState();
  const pathname = usePathname();
  const isPromotionExcludedPage = /\/(?:pricing|auth|login|pay-success|my-subscription|my-orders|my-credits)(?:\/|$)/.test(pathname);
  const [languagePromptOpen, setLanguagePromptOpen] = useState(false);
  const [promotionReady, setPromotionReady] = useState(false);

  useEffect(() => {
    // Wait for actual idle time, not just time since mount. Opening a modal
    // over an active generator locks scrolling and interrupts mobile input.
    let timer: number | undefined;
    let completed = false;
    const events = ["pointerdown", "keydown", "input", "change", "scroll"] as const;
    const options = { capture: true, passive: true };

    const schedule = () => {
      if (completed) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(showWhenIdle, PROMOTION_DEFER_MS);
    };
    const removeListeners = () => {
      events.forEach((event) => document.removeEventListener(event, handleInteraction, options));
      document.removeEventListener("visibilitychange", schedule);
    };
    const handleInteraction = (event: Event) => {
      // Once someone starts a draft, uploads a file, or chooses a tool, this
      // visit belongs to their work. Do not interrupt it after a quiet pause.
      if (event.type === "input" || event.type === "change" ||
          (event.type === "pointerdown" && event.target instanceof Element &&
            event.target.closest('[role="tab"]'))) {
        completed = true;
        window.clearTimeout(timer);
        removeListeners();
        return;
      }
      schedule();
    };
    const showWhenIdle = () => {
      const editing = document.activeElement?.matches(
        'input, textarea, select, [contenteditable="true"]'
      );
      const overlayOpen = Array.from(
        document.querySelectorAll<HTMLElement>('[role="menu"], [role="dialog"]')
      ).some((element) => element.getClientRects().length > 0);
      if (annualPromotionBlocked() || editing || overlayOpen) {
        schedule();
        return;
      }
      completed = true;
      removeListeners();
      setPromotionReady(true);
    };

    events.forEach((event) => document.addEventListener(event, handleInteraction, options));
    document.addEventListener("visibilitychange", schedule);
    schedule();
    return () => {
      completed = true;
      window.clearTimeout(timer);
      removeListeners();
    };
  }, []);

  // Capture once globally, including direct/referral visits without UTM tags.
  useEffect(() => {
    try {
      captureFirstTouchAttribution();
      reportBrandMigrationArrival();
    } catch {}
  }, []);

  const handleAcceptAnalytics = () => {
    acceptAll();
  };

  const handleDeclineAnalytics = () => {
    declineAll();
  };

  return (
    <>
      <CheckoutExitOffer />
      <CheckoutLanguageCapture />
      {children}
      
      {/* Language Switcher Prompt - 右下角，优先于 Cookie */}
      <LanguageSwitcherPrompt
        currentLocale={currentLocale}
        onOpenChange={setLanguagePromptOpen}
      />
      
      <ConditionalAnalytics
        canUseAnalytics={!isEuropeanCountry || canUseAnalytics}
        canUseMarketing={canUseMarketing}
      />
      {!isPromotionExcludedPage && promotionReady && annual.ready && !annual.offer && <EnterpriseUnlimitedEntrySequence />}
      
      {/* Cookie Consent Banner - 仅在欧洲且未同意、且语言弹窗已关闭后展示 */}
      {hasConsent === false && isEuropeanCountry && !languagePromptOpen && (
        <CookieConsentBanner
          onAcceptAnalytics={handleAcceptAnalytics}
          onDeclineAnalytics={handleDeclineAnalytics}
        />
      )}
    </>
  );
}

export default function ClientLayout(props: ClientLayoutProps) {
  return <AnnualUpsellProvider><ClientLayoutContent {...props} /></AnnualUpsellProvider>;
}
