"use client";

import { Button } from "@/components/ui/button";
import { Sparkles } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useTranslations } from "next-intl";
import { useAppContext } from "@/contexts/app";
import { NEW_USER_TRIAL_CREDITS } from "@/lib/new-user-trial";

const FREE_CREDITS = NEW_USER_TRIAL_CREDITS; // 与后端赠送逻辑保持一致

export default function FreeCreditsCta() {
  const { user, setShowSignModal } = useAppContext();
  const t = useTranslations("header");

  if (user) return null; // 仅未登录时显示

  return (
    <TooltipProvider>
      <Tooltip delayDuration={300}>
        <TooltipTrigger asChild>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowSignModal(true)}
            className="relative h-auto py-1.5 px-2 bg-transparent border-amber-300/40 text-amber-300 hover:bg-amber-300/10"
          >
            <div className="flex items-center gap-1">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-400"></span>
              </span>
              <Sparkles className="h-4 w-4" />
              <span className="text-xs font-semibold">{t("free_credits")}</span>
              <span className="ml-1 inline-flex items-center justify-center rounded-md bg-amber-400/20 px-1 py-0.5 text-[10px] font-bold text-amber-200">
                {FREE_CREDITS}
              </span>
            </div>
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="bg-amber-50 text-black border-amber-100">
          <div className="max-w-[260px]">
            <div className="text-sm font-semibold mb-1">{t("free_credits_tooltip_title")}</div>
            <div className="text-xs text-gray-700 mb-2">{t("free_credits_tooltip_desc", { count: FREE_CREDITS })}</div>
            <Button size="sm" className="h-7 px-2 bg-gradient-to-r from-amber-500 to-yellow-500 text-black hover:from-amber-600 hover:to-yellow-600" onClick={() => setShowSignModal(true)}>
              <span>{t("claim_now")}</span>
            </Button>
          </div>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
