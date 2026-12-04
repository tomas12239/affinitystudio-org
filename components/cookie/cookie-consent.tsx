"use client";

import { useState, useEffect } from "react";
import CookieConsent from "react-cookie-consent";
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
  onDeclineAnalytics 
}: CookieConsentBannerProps) {
  const t = useTranslations('cookie');
  const [showSettings, setShowSettings] = useState(false);
  const [preferences, setPreferences] = useState(DEFAULT_COOKIE_PREFERENCES);

  // Check if user has already made consent choices
  useEffect(() => {
    const savedConsent = localStorage.getItem('cookie-consent');
    if (savedConsent) {
      const consent = parseCookiePreferences(savedConsent);

      if (!consent) {
        localStorage.removeItem('cookie-consent');
        localStorage.removeItem('cookie-consent-timestamp');
        setPreferences(DEFAULT_COOKIE_PREFERENCES);
        return;
      }

      setPreferences(consent);
      
      // Load analytics if previously consented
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
    
    localStorage.setItem('cookie-consent', JSON.stringify(consent));
    localStorage.setItem('cookie-consent-timestamp', new Date().toISOString());
    setPreferences(consent);
    onAcceptAnalytics();
  };

  const handleDeclineAll = () => {
    const consent = {
      necessary: true,
      analytics: false,
      marketing: false,
    };
    
    localStorage.setItem('cookie-consent', JSON.stringify(consent));
    localStorage.setItem('cookie-consent-timestamp', new Date().toISOString());
    setPreferences(consent);
    onDeclineAnalytics();
  };

  const handleSavePreferences = () => {
    localStorage.setItem('cookie-consent', JSON.stringify(preferences));
    localStorage.setItem('cookie-consent-timestamp', new Date().toISOString());
    
    if (preferences.analytics) {
      onAcceptAnalytics();
    } else {
      onDeclineAnalytics();
    }
    
    setShowSettings(false);
  };

  const CookieSettingsModal = () => (
    <div data-annual-blocking="true" className="fixed inset-0 bg-black/50 z-[9999] flex items-center justify-center p-4">
      <div className="bg-white rounded-lg max-w-2xl w-full max-h-[80vh] overflow-y-auto">
        <div className="p-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-xl font-semibold">{t('settings.title')}</h2>
            <Button 
              variant="ghost" 
              size="sm"
              onClick={() => setShowSettings(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
          
          <p className="text-sm text-gray-600 mb-6">{t('settings.description')}</p>
          
          <div className="space-y-6">
            <div>
              <h3 className="font-medium mb-2">{t('settings.necessary.title')}</h3>
              <p className="text-sm text-gray-600 mb-2">
                {t('settings.necessary.description')}
              </p>
              <div className="flex items-center justify-between">
                <span className="text-sm">{t('settings.necessary.purposes.0')}</span>
                <span className="text-sm text-green-600 font-medium">{t('settings.necessary.always_enabled')}</span>
              </div>
            </div>

            <div>
              <h3 className="font-medium mb-2">{t('settings.analytics.title')}</h3>
              <p className="text-sm text-gray-600 mb-2">
                {t('settings.analytics.description')}
              </p>
              <div className="flex items-center justify-between">
                <span className="text-sm">Google Analytics 4 (anonymized traffic &amp; performance)</span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferences.analytics}
                    onChange={(e) => setPreferences({
                      ...preferences,
                      analytics: e.target.checked
                    })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 dark:peer-focus:ring-blue-800 rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-blue-600"></div>
                </label>
              </div>
            </div>

            <div>
              <h3 className="font-medium mb-2">{t('settings.marketing.title')}</h3>
              <p className="text-sm text-gray-600 mb-2">
                {t('settings.marketing.description')}
              </p>
              <div className="flex items-center justify-between">
                <span className="text-sm">{t('settings.marketing.purposes.0')}</span>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={preferences.marketing}
                    onChange={(e) => setPreferences({
                      ...preferences,
                      marketing: e.target.checked
                    })}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 dark:peer-focus:ring-blue-800 rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-blue-600"></div>
                </label>
              </div>
            </div>
          </div>

          <div className="flex gap-3 mt-6">
            <Button 
              onClick={handleSavePreferences}
              className="flex-1"
            >
              <span>{t('settings.save_settings')}</span>
            </Button>
            <Button 
              variant="outline" 
              onClick={() => setShowSettings(false)}
              className="flex-1"
            >
              <span>{t('common.cancel')}</span>
            </Button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Elegant bottom-right Cookie banner */}
      <div data-annual-blocking="true" className="fixed bottom-4 right-4 z-[9998] max-w-sm">
        <div className="bg-white rounded-lg shadow-xl border border-gray-200 p-4">
          <div className="flex items-start gap-3">
            <div className="flex-1">
              <h3 className="text-gray-900 font-medium text-sm mb-1">{t('banner.title')}</h3>
              <p className="text-gray-600 text-xs leading-relaxed mb-3">
                {t('banner.description').replace('{privacyLink}', '')}{" "}
                <a 
                  href="/privacy-policy" 
                  className="text-blue-600 hover:text-blue-500 underline"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <span>{t('banner.privacy_link')}</span>
                </a>
              </p>
              
              <div className="flex flex-col gap-2">
                <div className="flex gap-2">
                  <button
                    onClick={handleAcceptAll}
                    className="flex-1 bg-green-600 hover:bg-green-700 text-white text-xs px-3 py-2 rounded-md font-medium transition-colors"
                  >
                    <span>{t('banner.accept_all')}</span>
                  </button>
                  <button
                    onClick={handleDeclineAll}
                    className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs px-3 py-2 rounded-md font-medium transition-colors"
                  >
                    <span>{t('banner.reject_all')}</span>
                  </button>
                </div>
                
                <button
                  onClick={() => setShowSettings(true)}
                  className="flex items-center justify-center gap-1 text-gray-500 hover:text-gray-700 text-xs py-1 transition-colors"
                >
                  <Settings className="h-3 w-3" />
                  <span>{t('banner.settings')}</span>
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
