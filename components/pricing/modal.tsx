"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerFooter,
  DrawerTitle,
} from "@/components/ui/drawer";
import { Button } from "@/components/ui/button";
import { useAppContext } from "@/contexts/app";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useTranslations } from "next-intl";
import PricingI18n from "@/components/blocks/pricing-i18n";
import { X } from "lucide-react";
import { preloadPayPalCardFields } from "@/components/paypal/three-entry/paypal-three-entry-sdk-provider";
import { trackAnalyticsEvent } from "@/lib/analytics";

export default function PricingModal() {
  const t = useTranslations();
  const {
    showPricingModal,
    setShowPricingModal,
    pricingModalContext,
    user,
  } = useAppContext();
  const isDesktop = useMediaQuery("(min-width: 768px)");

  React.useEffect(() => {
    if (!user) return;
    void preloadPayPalCardFields().catch(() => {
      // The visible checkout keeps its existing error handling and can retry.
    });
  }, [user]);

  React.useEffect(() => {
    if (!showPricingModal) return;
    trackAnalyticsEvent("PricingModalViewed", {
      ...pricingModalContext,
      pricing_surface: "modal",
      modal_variant: pricingModalContext?.modal_variant || "default",
    });
  }, [pricingModalContext, showPricingModal]);

  if (isDesktop) {
    return (
      <Dialog open={showPricingModal} onOpenChange={setShowPricingModal} modal={true}>
        <DialogContent
          overlayClassName="bg-black/90 backdrop-blur-[6px]"
          className="!z-[9999] h-[94vh] max-h-[94vh] w-[calc(100vw-28px)] max-w-[96vw] gap-0 overflow-hidden rounded-[30px] border border-white/10 bg-[#191a20] p-0 text-white shadow-[0_34px_120px_rgba(0,0,0,0.82),inset_0_1px_0_rgba(255,255,255,0.035)] lg:w-[94vw] lg:max-w-[94vw] 2xl:max-w-[112rem] [&>button]:right-5 [&>button]:top-4 [&>button]:z-[10001] [&>button]:grid [&>button]:size-10 [&>button]:place-items-center [&>button]:rounded-full [&>button]:bg-black/45 [&>button]:text-white [&>button]:opacity-100 [&>button]:backdrop-blur-md [&>button:hover]:bg-black/70"
        >
          <div className="flex h-full min-h-0 flex-col p-3 sm:p-4 lg:p-6">
            <DialogHeader className="relative z-[10000] shrink-0 px-14 pb-3 pt-1 sm:pb-4">
              <DialogTitle className="text-center text-base font-bold text-white/80 sm:text-lg">
                <span>{t("upload.paywall_title")}</span>
              </DialogTitle>
            </DialogHeader>
            <div className="pricing-modal-compact relative z-[10000] min-h-0 flex-1 overflow-y-auto rounded-[22px] border border-white/[0.07] bg-black shadow-[inset_0_1px_0_rgba(255,255,255,0.025),0_18px_60px_rgba(0,0,0,0.42)] lg:rounded-[26px]">
              <PricingI18n />
            </div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Drawer open={showPricingModal} onOpenChange={setShowPricingModal}>
      <DrawerContent className="max-h-[95vh] bg-background border-border overflow-visible">
        <div className="sticky top-0 z-[9999] w-full border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85 px-4 pt-3 pb-2 min-h-[56px]">
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-10 shrink-0" aria-hidden />
            <DrawerTitle className="flex-1 min-w-0 text-base font-semibold text-foreground text-center leading-tight line-clamp-2 px-2">
              {t("upload.paywall_title")}
            </DrawerTitle>
            <DrawerClose asChild>
              <button
                className="shrink-0 inline-flex h-10 w-10 items-center justify-center rounded-full bg-white dark:bg-gray-800 border-2 border-gray-300 dark:border-gray-600 text-gray-900 dark:text-gray-100 shadow-xl hover:bg-gray-100 dark:hover:bg-gray-700 transition-all hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none"
                aria-label={t("sign_modal.close_title")}
              >
                <X className="h-5 w-5" />
                <span className="sr-only">{t("sign_modal.close_title")}</span>
              </button>
            </DrawerClose>
          </div>
        </div>
        <div className="px-4 overflow-y-auto max-h-[70vh] pb-4">
          <PricingI18n />
        </div>
        <DrawerFooter className="pt-4 border-t bg-background">
          <DrawerClose asChild>
            <Button variant="outline">
              <span>{t("sign_modal.close_title")}</span>
            </Button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  );
}
