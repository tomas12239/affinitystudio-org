"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useAppContext } from "@/contexts/app";
import { isAuthenticatedUser } from "@/lib/auth-user";

const LoginUpgradeOfferModal = dynamic(
  () => import("@/components/pricing/login-upgrade-offer-modal"),
  { ssr: false },
);

const STORAGE_KEY = "nbp_pricing_modal_last_shown";
const COOL_DOWN_MS = 2 * 60 * 60 * 1000;

export default function GlobalUpgradeOfferTrigger() {
  const pathname = usePathname();
  const isPricingPage = Boolean(
    pathname && /(?:^|\/)pricing(?:\/|$)/.test(pathname),
  );
  const {
    user,
    showSignModal,
    showPricingModal,
    setShowPricingModal,
  } = useAppContext();
  const [showUpgradeOffer, setShowUpgradeOffer] = useState(false);

  useEffect(() => {
    if (isPricingPage) {
      setShowUpgradeOffer(false);
      return;
    }
    if (!isAuthenticatedUser(user) || showSignModal || showPricingModal) return;

    // Trial credits must not make an unpaid user look like a paid customer.
    const isPaidUser = Boolean(user.credits?.is_recharged);
    if (isPaidUser) return;

    const now = Date.now();
    try {
      const lastShown = localStorage.getItem(STORAGE_KEY);
      const lastShownTs = lastShown ? Number(lastShown) : 0;
      if (Number.isFinite(lastShownTs) && now - lastShownTs < COOL_DOWN_MS) {
        return;
      }
    } catch {
      // If storage is unavailable, showing the offer is still safe.
    }

    setShowUpgradeOffer(true);
    try {
      localStorage.setItem(STORAGE_KEY, String(now));
    } catch {
      // Ignore storage failures; they must not block the post-login offer.
    }
  }, [isPricingPage, showPricingModal, showSignModal, user]);

  if (isPricingPage || !isAuthenticatedUser(user) || !showUpgradeOffer) return null;

  return (
    <LoginUpgradeOfferModal
      open={showUpgradeOffer}
      onOpenChange={setShowUpgradeOffer}
      onUpgrade={() => {
        setShowUpgradeOffer(false);
        setShowPricingModal(true);
      }}
    />
  );
}
