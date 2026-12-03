"use client";

import PricingModal from "@/components/pricing/modal";
import MobileStarterPricingModal from "@/components/pricing/mobile-starter-pricing-modal";
import { useMediaQuery } from "@/hooks/useMediaQuery";

export default function ResponsivePricingModal() {
  const isDesktop = useMediaQuery("(min-width: 768px)");

  return isDesktop ? <PricingModal /> : <MobileStarterPricingModal />;
}
