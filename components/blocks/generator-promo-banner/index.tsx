import { ArrowRight, BadgePercent } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { Link } from "@/i18n/routing";
import TrackClick from "@/components/analytics/track-click";

/**
 * A server-rendered promotion placed after the homepage generator.
 *
 * It deliberately has no client state or dependency on generation state, so
 * it is safe for Google Translate and does not alter upload, credit, or model
 * behaviour in the generator above it.
 */
export default async function GeneratorPromoBanner() {
  const t = await getTranslations("banner");

  return (
    <section
      aria-label={t("annual_sale_50")}
      className="landing-wide-shell pb-2 pt-1 sm:pb-3 sm:pt-2"
    >
      <div className="relative mx-auto max-w-[1440px] overflow-hidden rounded-xl border border-emerald-300/20 bg-[#071612] shadow-[0_14px_36px_rgba(0,0,0,0.24)]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_8%_0%,rgba(110,231,183,0.22),transparent_33%),radial-gradient(circle_at_94%_105%,rgba(74,222,128,0.2),transparent_34%),linear-gradient(105deg,rgba(4,42,34,0.96),rgba(7,35,30,0.98)_52%,rgba(16,83,62,0.9))]" />
        <div className="relative flex min-h-12 items-center justify-between gap-2 px-3 py-1.5 sm:min-h-14 sm:gap-3 sm:px-4 lg:px-5">
          <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
            <div className="hidden size-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/[0.12] text-emerald-100 min-[360px]:flex sm:size-9">
              <BadgePercent className="size-4" aria-hidden="true" />
            </div>
            <p className="min-w-0 whitespace-nowrap text-[10px] font-extrabold tracking-[-0.01em] text-white min-[340px]:text-xs sm:text-base">
              <span className="sm:hidden">{t("annual_sale_50_mobile")}</span>
              <span className="hidden sm:inline">{t("annual_sale_50")}</span>
            </p>
          </div>

          <TrackClick
            eventName="promotion_clicked"
            eventProps={{ action: "open_pricing", source: "generator_banner" }}
          >
            <Link
              href="/pricing"
              aria-label={t("claim_now")}
              className="group inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg border border-white/20 bg-white px-2 text-[11px] font-extrabold text-emerald-950 shadow-[0_8px_20px_rgba(0,0,0,0.18)] transition-transform duration-200 hover:-translate-y-0.5 hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-emerald-950 min-[340px]:px-2.5 min-[340px]:text-xs sm:h-9 sm:gap-1.5 sm:px-3"
            >
              <span className="hidden min-[340px]:inline">{t("claim_now")}</span>
              <ArrowRight className="size-3.5 transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          </TrackClick>
        </div>
      </div>
    </section>
  );
}
