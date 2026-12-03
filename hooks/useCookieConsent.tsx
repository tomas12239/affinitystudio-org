"use client";

import { useState, useEffect, useCallback } from 'react';
import {
  DEFAULT_COOKIE_PREFERENCES,
  parseCookiePreferences,
  type CookiePreferences,
} from '@/lib/cookie-consent';

export type { CookiePreferences } from '@/lib/cookie-consent';

export function useCookieConsent() {
  const [hasConsent, setHasConsent] = useState<boolean | null>(null);
  const [preferences, setPreferences] = useState<CookiePreferences>(DEFAULT_COOKIE_PREFERENCES);

  // Check for existing consent on mount
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedConsent = localStorage.getItem('cookie-consent');
      if (savedConsent) {
        const consent = parseCookiePreferences(savedConsent);

        if (consent) {
          setPreferences(consent);
          setHasConsent(true);
        } else {
          localStorage.removeItem('cookie-consent');
          localStorage.removeItem('cookie-consent-timestamp');
          setPreferences(DEFAULT_COOKIE_PREFERENCES);
          setHasConsent(false);
        }
      } else {
        setHasConsent(false);
      }
    }
  }, []);

  const updatePreferences = useCallback((newPreferences: CookiePreferences) => {
    setPreferences(newPreferences);
    localStorage.setItem('cookie-consent', JSON.stringify(newPreferences));
    localStorage.setItem('cookie-consent-timestamp', new Date().toISOString());
    setHasConsent(true);
  }, []);

  const acceptAll = useCallback(() => {
    const allAccepted: CookiePreferences = {
      necessary: true,
      analytics: true,
      marketing: true,
    };
    updatePreferences(allAccepted);
  }, [updatePreferences]);

  const declineAll = useCallback(() => {
    const onlyNecessary: CookiePreferences = {
      necessary: true,
      analytics: false,
      marketing: false,
    };
    updatePreferences(onlyNecessary);
  }, [updatePreferences]);

  const resetConsent = useCallback(() => {
    localStorage.removeItem('cookie-consent');
    localStorage.removeItem('cookie-consent-timestamp');
    setHasConsent(false);
    setPreferences(DEFAULT_COOKIE_PREFERENCES);
  }, []);

  // Check if consent is still valid (not older than 365 days)
  const isConsentValid = useCallback(() => {
    const timestamp = localStorage.getItem('cookie-consent-timestamp');
    if (!timestamp) return false;
    
    const consentDate = new Date(timestamp);
    const now = new Date();
    const daysDiff = (now.getTime() - consentDate.getTime()) / (1000 * 3600 * 24);
    
    return daysDiff < 365;
  }, []);

  return {
    hasConsent,
    preferences,
    acceptAll,
    declineAll,
    updatePreferences,
    resetConsent,
    isConsentValid,
    // Convenience getters
    canUseAnalytics: preferences.analytics,
    canUseMarketing: preferences.marketing,
  };
}
