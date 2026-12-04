"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useCookieConsent } from "@/hooks/useCookieConsent";
import { Shield, BarChart3, Target } from "lucide-react";

export default function CookieSettingsPage() {
  const { preferences, updatePreferences, resetConsent } = useCookieConsent();
  const [localPreferences, setLocalPreferences] = useState(preferences);
  const [isSaved, setIsSaved] = useState(false);

  useEffect(() => {
    setLocalPreferences(preferences);
  }, [preferences]);

  const handleSave = () => {
    updatePreferences(localPreferences);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2000);
  };

  const handleReset = () => {
    resetConsent();
    setLocalPreferences({
      necessary: true,
      analytics: false,
      marketing: false,
    });
  };

  return (
    <div className="min-h-screen bg-[#050505] py-16 text-[#f5f2eb] sm:py-24">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <div className="mb-12 text-center">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-[#a7f175]">
            Privacy Preferences
          </p>
          <h1 className="font-serif text-3xl font-bold tracking-tight text-white sm:text-5xl">
            Cookie Settings
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-[#c2bdb3] sm:text-base">
            Control how AffinityStudio uses essential session cookies and optional analytics measurement in your browser.
          </p>
        </div>

        <div className="space-y-6">
          <div className="rounded-3xl border border-white/10 bg-[#121110] p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <Shield className="mt-1 h-5 w-5 shrink-0 text-[#a7f175]" />
                <div>
                  <h2 className="text-lg font-semibold text-white">Essential Cookies</h2>
                  <p className="mt-1 text-sm text-[#c2bdb3]">
                    Required for sign-in sessions, credit balance security, and saving your preference choices.
                  </p>
                </div>
              </div>
              <span className="shrink-0 rounded-full border border-[#a7f175]/30 bg-[#a7f175]/10 px-3 py-1 text-xs font-semibold text-[#a7f175]">
                Always active
              </span>
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-[#121110] p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <BarChart3 className="mt-1 h-5 w-5 shrink-0 text-[#a7f175]" />
                <div>
                  <h2 className="text-lg font-semibold text-white">Analytics Cookies</h2>
                  <p className="mt-1 text-sm text-[#c2bdb3]">
                    Helps us measure page performance and tool usage via Google Analytics 4 with IP anonymization enabled.
                  </p>
                </div>
              </div>
              <Switch
                checked={localPreferences.analytics}
                onCheckedChange={(checked) =>
                  setLocalPreferences({ ...localPreferences, analytics: checked })
                }
              />
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-[#121110] p-6 sm:p-8">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <Target className="mt-1 h-5 w-5 shrink-0 text-[#a7f175]" />
                <div>
                  <h2 className="text-lg font-semibold text-white">Marketing Preferences</h2>
                  <p className="mt-1 text-sm text-[#c2bdb3]">
                    Optional campaign attribution storage. Disabled by default when you decline optional cookies.
                  </p>
                </div>
              </div>
              <Switch
                checked={localPreferences.marketing}
                onCheckedChange={(checked) =>
                  setLocalPreferences({ ...localPreferences, marketing: checked })
                }
              />
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col gap-4 sm:flex-row">
          <Button
            onClick={handleSave}
            className="flex-1 rounded-full bg-[#a7f175] text-sm font-semibold text-[#0b0d0a] hover:bg-[#b9f78d]"
            size="lg"
          >
            <span>{isSaved ? "Preferences Saved" : "Save Preferences"}</span>
          </Button>
          <Button
            variant="outline"
            onClick={handleReset}
            className="flex-1 rounded-full border-white/15 bg-transparent text-sm text-white hover:bg-white/10"
            size="lg"
          >
            <span>Reset Preferences</span>
          </Button>
        </div>

        <p className="mt-8 text-center text-xs text-[#9e9990]">
          Review full details in our{" "}
          <Link href="/cookie-policy/" className="text-[#a7f175] underline underline-offset-4">
            Cookie Policy
          </Link>{" "}
          and{" "}
          <Link href="/privacy-policy/" className="text-[#a7f175] underline underline-offset-4">
            Privacy Policy
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
