"use client";

import { ArrowRight, Infinity } from "lucide-react";
import { useTranslations } from "next-intl";

import { Link } from "@/i18n/routing";

export default function BrandUpgradeNotice() {
  const t = useTranslations("brand_upgrade");

  return (
    <aside
      aria-label={t("unlimited_notice_label")}
      className="sticky top-0 z-50 h-[var(--brand-upgrade-notice-height)] overflow-hidden border-b border-black/20 bg-[#b8ff2c] text-[#101608] shadow-[0_8px_30px_rgba(184,255,44,0.14)]"
    >
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_-170%,rgba(255,255,255,0.72),transparent_60%),linear-gradient(90deg,rgba(255,255,255,0.1),transparent_35%,rgba(16,22,8,0.07))]" />
      <div className="relative mx-auto flex h-full max-w-[1500px] items-center justify-center gap-2 px-2.5 sm:gap-4 sm:px-5">
        <span className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-[#101608] px-2.5 text-[8px] font-black uppercase tracking-[0.08em] text-[#b8ff2c] shadow-[0_7px_22px_rgba(16,22,8,0.18)] min-[390px]:text-[9px] sm:h-8 sm:px-3 sm:text-[10px]">
          <Infinity className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">
            {t("unlimited_badge")}
          </span>
        </span>
        <p className="min-w-0 max-w-4xl flex-1 overflow-hidden text-center font-black leading-4 tracking-[-0.02em] text-[#101608] sm:flex-none sm:text-sm sm:leading-5 lg:text-base">
          <span className="whitespace-nowrap text-[11px] min-[390px]:text-xs sm:hidden">
            {t("unlimited_mobile")}
          </span>
          <span className="hidden sm:inline">{t("unlimited_title")}</span>
        </p>
        <Link
          href="/pricing"
          aria-label={t("unlimited_cta")}
          className="group inline-flex h-7 shrink-0 items-center justify-center gap-1 rounded-full bg-[#101608] px-2.5 text-[9px] font-black text-[#b8ff2c] shadow-[0_8px_24px_rgba(16,22,8,0.2)] transition duration-200 hover:-translate-y-0.5 hover:bg-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#101608] focus-visible:ring-offset-2 focus-visible:ring-offset-[#b8ff2c] min-[360px]:px-3 min-[360px]:text-[10px] sm:h-9 sm:gap-1.5 sm:px-4 sm:text-xs"
        >
          <span className="sm:hidden">
            {t("unlimited_cta_mobile")}
          </span>
          <span className="hidden sm:inline">
            {t("unlimited_cta")}
          </span>
          <ArrowRight
            className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      </div>
    </aside>
  );
}
