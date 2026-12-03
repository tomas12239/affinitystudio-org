"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { useAppContext } from "@/contexts/app";
import { Button } from "@/components/ui/button";
import { Rocket, Sparkles, X } from "lucide-react";
import { trackAnalyticsEvent } from "@/lib/analytics";

const COOKIE_NAME = "top-banner-cta-dismissed";
const COOKIE_DAYS = 1;
export default function TopBannerCta() {
  const { user, setShowPricingModal } = useAppContext();
  const t = useTranslations("banner");
  const [open, setOpen] = useState<boolean>(true);
  const [userCredits, setUserCredits] = useState<number | null>(null);

  // 初始化：检查是否被关闭
  useEffect(() => {
    const dismissed = document.cookie
      .split("; ")
      .find((row) => row.startsWith(`${COOKIE_NAME}=`));
    if (dismissed) setOpen(false);
  }, []);

  // 标记 userCredits 是否已加载完毕，避免闪烁
  const [creditsLoaded, setCreditsLoaded] = useState<boolean>(false);

  // fetch user credits when logged in
  useEffect(() => {
    const fetchCredits = async () => {
      try {
        const response = await fetch("/api/get-user-credits", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        });
        if (response.ok) {
          const result = await response.json();
          if (result?.code === 0) {
            setUserCredits(result.data?.left_credits ?? 0);
          } else {
            setUserCredits(0);
          }
        } else {
          setUserCredits(0);
        }
      } catch {
        setUserCredits(0);
      } finally {
        setCreditsLoaded(true);
      }
    };

    if (user) {
      // 已登录：先标记为未加载，再去请求
      setCreditsLoaded(false);
      fetchCredits();
    } else {
      // 未登录用户不依赖积分，直接视为已加载
      setUserCredits(null);
      setCreditsLoaded(true);
    }
  }, [user]);

  // 显示规则：
  // - 未登录用户：直接显示横幅 CTA
  // - 已登录用户：
  //   - 从未付费（is_recharged !== true）→ 显示横幅 CTA（无论有无赠送积分）
  //   - 已付费（is_recharged === true）→ 不显示
  // - 在 userCredits/loading 未完成时先不显示，避免闪烁
  const isPaidUser = Boolean(user?.credits?.is_recharged);
  const shouldShow =
    !user || // 未登录
    (user && !isPaidUser); // 已登录但从未付费

  if (!open || !creditsLoaded || !shouldShow) return null;

  const handleClose = () => {
    setOpen(false);
    const d = new Date();
    d.setDate(d.getDate() + COOKIE_DAYS);
    document.cookie = `${COOKIE_NAME}=true; Path=/; SameSite=Lax; Expires=${d.toUTCString()}`;
  };

  const handleClaimClick = () => {
    trackAnalyticsEvent("promotion_clicked", {
      action: "open_pricing",
      source: "top_banner",
    });

    // 同步定价页分组到「年付」，与定价组件的自定义事件机制保持一致
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("pricing:set-group", { detail: "yearly" }));
    }

    const usePricingModal = process.env.NEXT_PUBLIC_USE_PRICING_MODAL === "true";
    if (usePricingModal) {
      setShowPricingModal(true);
    } else {
      window.location.href = "/pricing";
    }
  };

  return (
    <div className="block">
      {/* Full-width gradient bar */}
      <div className="w-full bg-gradient-to-r from-emerald-700 via-emerald-500 to-teal-400 shadow-[0_1px_0_rgba(255,255,255,0.35)_inset]">
        <div className="relative mx-auto max-w-[1400px] px-2.5 md:h-14 md:px-4">
          <div className="flex min-h-10 items-center justify-between gap-2 md:h-full md:justify-center md:gap-3">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-950 text-lime-300 shadow-sm shadow-emerald-950/25">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <span className="truncate text-[11px] font-black text-white sm:text-sm">
                {t("new_pricing")}
              </span>
            </div>

            {/* Second row (mobile) / Center part (desktop): Main text, CTA button and close */}
            <div className="flex shrink-0 items-center justify-center gap-1.5 md:gap-3">
              {/* Main text */}
              <div className="hidden items-center justify-center sm:flex">
                <div className="text-[10px] md:text-sm font-semibold text-white text-center leading-tight md:leading-normal whitespace-nowrap">
                  {t("get_70_off_annual")}
                </div>
              </div>

              {/* CTA button and close */}
              <div className="flex items-center gap-1.5">
                <Rocket className="hidden h-4 w-4 text-white sm:block" />
                <Button
                  size="sm"
                  className="h-7 rounded-full bg-white px-3 text-[10px] font-semibold text-emerald-700 hover:bg-white/90 md:h-9 md:px-4 md:text-sm"
                  onClick={handleClaimClick}
                >
                  <span>{t("claim_70_off")}</span>
                </Button>
                <button
                  aria-label="close"
                  className="rounded-md p-1 hover:bg-emerald-950/10"
                  onClick={handleClose}
                >
                  <X className="h-4 w-4 text-white" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
