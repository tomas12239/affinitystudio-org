"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { X, Settings } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  DEFAULT_COOKIE_PREFERENCES,
  parseCookiePreferences,
} from "@/lib/cookie-consent";

interface CookieConsentBannerProps {
  onAcceptAnalytics: () => void;
  onDeclineAnalytics: () => void;
}

export default function CookieConsentBanner({
  onAcceptAnalytics,
  onDeclineAnalytics,
}: CookieConsentBannerProps) {
  const t = useTranslations("cookie");
  const [showSettings, setShowSettings] = useState(false);
  const [preferences, setPreferences] = useState(DEFAULT_COOKIE_PREFERENCES);

  useEffect(() => {
    const savedConsent = localStorage.getItem("cookie-consent");
    if (savedConsent) {
      const consent = parseCookiePreferences(savedConsent);

      if (!consent) {
        localStorage.removeItem("cookie-consent");
        localStorage.removeItem("cookie-consent-timestamp");
        setPreferences(DEFAULT_COOKIE_PREFERENCES);
        return;
      }

      setPreferences(consent);

      if (consent.analytics) {
        onAcceptAnalytics();
      }
    }
  }, [onAcceptAnalytics]);

  const handleAcceptAll = () => {
    const consent = {
      necessary: true,
      analytics: true,
      marketing: true,
    };

    localStorage.setItem("cookie-consent", JSON.stringify(consent));
    localStorage.setItem("cookie-consent-timestamp", new Date().toISOString());
    setPreferences(consent);
    onAcceptAnalytics();
  };

  const handleDeclineAll = () => {
    const consent = {
      necessary: true,
      analytics: false,
      marketing: false,
    };

    localStorage.setItem("cookie-consent", JSON.stringify(consent));
    localStorage.setItem("cookie-consent-timestamp", new Date().toISOString());
    setPreferences(consent);
    onDeclineAnalytics();
  };

  const handleSavePreferences = () => {
    localStorage.setItem("cookie-consent", JSON.stringify(preferences));
    localStorage.setItem("cookie-consent-timestamp", new Date().toISOString());

    if (preferences.analytics) {
      onAcceptAnalytics();
    } else {
      onDeclineAnalytics();
    }

    setShowSettings(false);
  };

  const CookieSettingsModal = () => (
    <div
      data-annual-blocking="true"
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
    >
      <div className="max-h-[80vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/15 bg-[#121110] text-[#f5f2eb] shadow-2xl">
        <div className="p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-xl font-bold text-[#f5f2eb]">
              <span>{t("settings.title")}</span>
            </h2>
            <Button
              variant="ghost"
              size="sm"
              className="text-[#c8c3ba] hover:bg-white/10 hover:text-white"
              onClick={() => setShowSettings(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          <p className="mb-6 text-sm text-[#a8a39b]">
            <span>{t("settings.description")}</span>
          </p>

          <div className="space-y-6">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <h3 className="mb-1.5 font-semibold text-[#f5f2eb]">
                <span>{t("settings.necessary.title")}</span>
              </h3>
              <p className="mb-2 text-sm text-[#a8a39b]">
                <span>{t("settings.necessary.description")}</span>
              </p>
              <div className="flex items-center justify-between">
                <span className="text-sm text-[#d8d3ca]">
                  {t("settings.necessary.purposes.0")}
                </span>
                <span className="text-sm font-semibold text-[#a7f175]">
                  {t("settings.necessary.always_enabled")}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <h3 className="mb-1.5 font-semibold text-[#f5f2eb]">
                <span>{t("settings.analytics.title")}</span>
              </h3>
              <p className="mb-2 text-sm text-[#a8a39b]">
                <span>{t("settings.analytics.description")}</span>
              </p>
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm text-[#d8d3ca]">
                  Google Analytics 4 (anonymized traffic &amp; performance)
                </span>
                <label className="relative inline-flex shrink-0 cursor-pointer items-center">
                  <input
                    type="checkbox"
                    checked={preferences.analytics}
                    onChange={(e) =>
                      setPreferences({
                        ...preferences,
                        analytics: e.target.checked,
                      })
                    }
                    className="peer sr-only"
                  />
                  <div className="peer h-6 w-11 rounded-full bg-white/15 after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all after:content-[''] peer-checked:bg-[#a7f175] peer-checked:after:translate-x-full peer-checked:after:bg-[#0c100b]" />
                </label>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
              <h3 className="mb-1.5 font-semibold text-[#f5f2eb]">
                <span>{t("settings.marketing.title")}</span>
              </h3>
              <p className="mb-2 text-sm text-[#a8a39b]">
                <span>{t("settings.marketing.description")}</span>
              </p>
              <div className="flex items-center justify-between gap-4">
                <span className="text-sm text-[#d8d3ca]">
                  {t("settings.marketing.purposes.0")}
                </span>
                <label className="relative inline-flex shrink-0 cursor-pointer items-center">
                  <input
                    type="checkbox"
                    checked={preferences.marketing}
                    onChange={(e) =>
                      setPreferences({
                        ...preferences,
                        marketing: e.target.checked,
                      })
                    }
                    className="peer sr-only"
                  />
                  <div className="peer h-6 w-11 rounded-full bg-white/15 after:absolute after:left-[2px] after:top-[2px] after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all after:content-[''] peer-checked:bg-[#a7f175] peer-checked:after:translate-x-full peer-checked:after:bg-[#0c100b]" />
                </label>
              </div>
            </div>
          </div>

          <div className="mt-6 flex gap-3">
            <Button
              onClick={handleSavePreferences}
              className="flex-1 bg-[#a7f175] font-bold text-[#0c100b] hover:bg-[#baf690]"
            >
              <span>{t("settings.save_settings")}</span>
            </Button>
            <Button
              variant="outline"
              onClick={() => setShowSettings(false)}
              className="flex-1 border-white/15 bg-white/[0.05] text-[#f5f2eb] hover:bg-white/[0.12]"
            >
              <span>{t("common.cancel")}</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <div
        data-annual-blocking="true"
        className="fixed bottom-4 right-4 z-[9998] max-w-sm"
      >
        <div className="rounded-2xl border border-white/15 bg-[#121110]/95 p-4 text-[#f5f2eb] shadow-[0_20px_50px_rgba(0,0,0,0.55)] backdrop-blur-md">
          <div className="flex items-start gap-3">
            <div className="flex-1">
              <h3 className="mb-1 text-sm font-bold text-[#f5f2eb]">
                <span>{t("banner.title")}</span>
              </h3>
              <p className="mb-3 text-xs leading-relaxed text-[#b7b2a9]">
                <span>{t("banner.description").replace("{privacyLink}", "")}</span>{" "}
                <a
                  href="/privacy-policy"
                  className="text-[#a7f175] underline underline-offset-2 hover:text-[#baf690]"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span>{t("banner.privacy_link")}</span>
                </a>
              </p>

              <div className="flex flex-col gap-2">
                <div className="flex gap-2">
                  <button
                    onClick={handleAcceptAll}
                    className="flex-1 rounded-lg bg-[#a7f175] px-3 py-2 text-xs font-bold text-[#0c100b] transition-colors hover:bg-[#baf690]"
                  >
                    <span>{t("banner.accept_all")}</span>
                  </button>
                  <button
                    onClick={handleDeclineAll}
                    className="flex-1 rounded-lg border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-semibold text-[#e4dfd7] transition-colors hover:bg-white/[0.12]"
                  >
                    <span>{t("banner.reject_all")}</span>
                  </button>
                </div>

                <button
                  onClick={() => setShowSettings(true)}
                  className="flex items-center justify-center gap-1 py-1 text-xs text-[#9c978e] transition-colors hover:text-[#f5f2eb]"
                >
                  <Settings className="h-3 w-3" />
                  <span>{t("banner.settings")}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {showSettings && <CookieSettingsModal />}
    </>
  );
}
