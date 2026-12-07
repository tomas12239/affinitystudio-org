"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ArrowRight, MoveHorizontal } from "lucide-react";
import { localizePath } from "@/i18n/locale";

export type BeforeAfterItem = {
  id: string;
  title: string;
  toolTag?: string;
  beforeLabel?: string;
  afterLabel?: string;
  beforeImage: string;
  afterImage: string;
  caption: string;
  href?: string;
  ctaLabel?: string;
};

export default function SplitCompareCard({ item }: { item: BeforeAfterItem }) {
  const locale = useLocale();
  const t = useTranslations("affinityHome");
  const [split, setSplit] = useState(50);

  return (
    <article className="flex flex-col overflow-hidden rounded-3xl border border-white/10 bg-[#161513] transition hover:border-[#a7f175]/35">
      {/* Keep interactive wipe math strictly LTR even on RTL pages */}
      <div
        dir="ltr"
        className="relative aspect-[16/10] w-full select-none overflow-hidden bg-[#0a0a09]"
      >
        {/* After (full) */}
        <img
          src={item.afterImage}
          alt={`${item.title} ${item.afterLabel || t("afterLabel")}`}
          width={1280}
          height={720}
          className="absolute inset-0 h-full w-full object-cover"
          loading="eager"
        />
        {/* Before (clipped) */}
        <div
          className="absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }}
        >
          <img
            src={item.beforeImage}
            alt={`${item.title} ${item.beforeLabel || t("beforeLabel")}`}
            width={1280}
            height={720}
            className="h-full w-full object-cover"
            loading="eager"
          />
        </div>
        {/* Divider line + handle */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#a7f175] shadow-[0_0_16px_rgba(167,241,117,0.85)]"
          style={{ left: `${split}%` }}
        >
          <span className="absolute left-1/2 top-1/2 grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-[#050505] bg-[#a7f175] text-[#050505] shadow-lg">
            <MoveHorizontal className="size-4" />
          </span>
        </div>

        {/* Labels */}
        <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/75 px-2.5 py-0.5 text-[11px] font-semibold text-[#e5e0d8] backdrop-blur-xs">
          {item.beforeLabel || t("beforeLabel")}
        </span>
        <span className="pointer-events-none absolute right-3 top-3 rounded-full bg-[#a7f175] px-2.5 py-0.5 text-[11px] font-bold text-[#0a0d08]">
          {item.afterLabel || t("afterLabel")}
        </span>

        {/* Accessible range slider overlay */}
        <input
          type="range"
          min={5}
          max={95}
          value={split}
          onChange={(e) => setSplit(Number(e.target.value))}
          aria-label={`${item.title} (${item.beforeLabel || t("beforeLabel")} / ${item.afterLabel || t("afterLabel")})`}
          className="absolute inset-0 h-full w-full cursor-ew-resize opacity-0"
        />
      </div>

      <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
        <div>
          {item.toolTag && (
            <span className="inline-block rounded-full border border-[#a7f175]/30 bg-[#a7f175]/10 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#a7f175]">
              {item.toolTag}
            </span>
          )}
          <h3 className="mt-2.5 font-serif text-xl font-bold text-white">
            <span>{item.title}</span>
          </h3>
          <p className="mt-2 text-sm leading-6 text-[#aba69d]">
            <span>{item.caption}</span>
          </p>
        </div>
        {item.href && (
          <div className="mt-4 pt-2">
            <Link
              href={localizePath(locale, item.href)}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#a7f175] transition hover:text-[#cef9ad]"
            >
              <span>{item.ctaLabel || t("openTool")}</span>
              <ArrowRight
                className="size-4 rtl:rotate-180"
                aria-hidden="true"
              />
            </Link>
          </div>
        )}
      </div>
    </article>
  );
}
