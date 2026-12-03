"use client";

import Analytics from "@/components/analytics";
import { CacheKey } from "@/services/constant";
import SignModal from "@/components/sign/modal";
import ResponsivePricingModal from "@/components/pricing/responsive-pricing-modal";
import { Toaster } from "@/components/ui/sonner";
import { cacheGet } from "@/lib/cache";
import { useAppContext } from "@/contexts/app";
import { ReactNode, useEffect, useLayoutEffect } from "react";
import GoogleTranslateDomGuard from "@/components/google-translate-dom-guard";
import GlobalUpgradeOfferTrigger from "@/components/pricing/global-upgrade-offer-trigger";

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { theme, setTheme } = useAppContext();

  useEffect(() => {
    const themeInCache = cacheGet(CacheKey.Theme);
    if (themeInCache) {
      // theme setted
      if (["dark", "light"].includes(themeInCache)) {
        setTheme(themeInCache);
        return;
      }
    } else {
      // theme not set
      const defaultTheme = process.env.NEXT_PUBLIC_DEFAULT_THEME;
      if (defaultTheme && ["dark", "light"].includes(defaultTheme)) {
        setTheme(defaultTheme);
        return;
      }
    }

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    setTheme(mediaQuery.matches ? "dark" : "light");

    const handleChange = () => {
      setTheme(mediaQuery.matches ? "dark" : "light");
    };
    mediaQuery.addListener(handleChange);

    return () => {
      mediaQuery.removeListener(handleChange);
    };
  }, []);

  useLayoutEffect(() => {
    if (!theme || !["dark", "light"].includes(theme)) return;
    const root = document.documentElement;
    root.classList.remove("dark", "light");
    root.classList.add(theme);
    root.style.colorScheme = theme;
  }, [theme]);

  return (
    <>
      <GoogleTranslateDomGuard />
      {children}

      <Toaster position="top-center" richColors />
      <SignModal />
      <GlobalUpgradeOfferTrigger />
      <ResponsivePricingModal />
      <Analytics />
    </>
  );
}
