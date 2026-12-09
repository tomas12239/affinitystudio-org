import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Mail } from "lucide-react";
import { SITE_EMAIL } from "@/lib/seo";
import { localizePath } from "@/i18n/locale";
import AffinityLocaleSwitcher from "@/components/sites/affinity-studio/locale-switcher";

export default async function AffinityFooter() {
  const locale = await getLocale();
  const t = await getTranslations("affinityFooter");
  const navT = await getTranslations("affinityNav");
  const footerT = await getTranslations("footer");

  const toolLinks = [
    { href: "/#studio", label: t("aiPhotoEditor") },
    { href: "/ai-background-remover/", label: navT("tools.bgLabel") },
    { href: "/ai-object-remover/", label: navT("tools.objLabel") },
    { href: "/ai-photo-upscaler/", label: navT("tools.upLabel") },
    { href: "/ai-photo-enhancer/", label: navT("tools.enhLabel") },
    { href: "/ai-product-photography/", label: navT("tools.prodLabel") },
    { href: "/ai-vector-generator/", label: navT("tools.vecLabel") },
  ];

  const platformLinks = [
    { href: "/pricing/", label: t("pricingCreditPacks") },
    { href: "/about/", label: t("aboutAffinityStudio") },
    { href: "/contact/", label: t("contactSupport") },
    { href: "/cookie-settings/", label: t("cookieSettings") },
  ];

  const legalLinks = [
    { href: "/privacy-policy/", label: footerT("privacy_policy") },
    { href: "/terms-of-service/", label: footerT("terms_of_service") },
    { href: "/refund-policy/", label: footerT("refund_policy") },
    { href: "/cookie-policy/", label: footerT("cookie_policy") },
  ];

  return (
    <footer className="relative overflow-hidden border-t border-white/[0.08] bg-[#050505] pt-16 text-[#d6d1c8]">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-12 pb-14 lg:grid-cols-12">
          {/* Brand + Independence disclosure */}
          <div className="lg:col-span-5">
            <Link
              href={localizePath(locale, "/")}
              className="inline-flex items-center gap-2.5"
            >
              <img
                src="/logo.svg"
                alt="AffinityStudio logo"
                width={34}
                height={34}
                className="size-8 rounded-lg"
              />
              <span
                translate="no"
                className="notranslate font-serif text-xl font-bold tracking-tight text-white"
              >
                AffinityStudio
              </span>
            </Link>

            <p className="mt-4 max-w-md text-sm leading-6 text-[#a8a39b]">
              <span>{t("tagline")}</span>
            </p>

            <div className="mt-5 inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#121110] px-3.5 py-2 text-sm text-[#e5e0d8]">
              <Mail className="size-4 text-[#a7f175]" aria-hidden="true" />
              <a
                href={`mailto:${SITE_EMAIL}`}
                className="transition-colors hover:text-[#a7f175]"
              >
                <span translate="no" className="notranslate">
                  {SITE_EMAIL}
                </span>
              </a>
            </div>

            <p className="mt-5 max-w-md text-xs leading-5 text-[#7f7a72]">
              <span>{t("independence")}</span>
            </p>
          </div>

          {/* 3 Link columns */}
          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#a7f175]">
                <span>{t("colTools")}</span>
              </p>
              <ul className="mt-4 space-y-2.5 text-sm">
                {toolLinks.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={localizePath(locale, item.href)}
                      className="text-[#c5c0b7] transition hover:text-white"
                    >
                      <span>{item.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#a7f175]">
                <span>{t("colPlatform")}</span>
              </p>
              <ul className="mt-4 space-y-2.5 text-sm">
                {platformLinks.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={localizePath(locale, item.href)}
                      className="text-[#c5c0b7] transition hover:text-white"
                    >
                      <span>{item.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#a7f175]">
                <span>{t("colLegal")}</span>
              </p>
              <ul className="mt-4 space-y-2.5 text-sm">
                {legalLinks.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={localizePath(locale, item.href)}
                      className="text-[#c5c0b7] transition hover:text-white"
                    >
                      <span>{item.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Bottom copyright bar + compact language selector */}
        <div className="flex flex-col items-start justify-between gap-3 border-t border-white/[0.08] py-5 text-xs text-[#8a857d] sm:flex-row sm:items-center">
          <p>
            <span>{t("copyright")}</span>
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <p>
              <span>{t("supportLine")}</span>
            </p>
            <AffinityLocaleSwitcher placement="footer" />
          </div>
        </div>
      </div>

      {/* Signature oversized obsidian studio watermark */}
      <div
        aria-hidden="true"
        className="pointer-events-none relative mx-auto max-w-[1440px] select-none overflow-hidden px-4 pb-2 pt-4"
      >
        <div className="border-t border-white/[0.06] pt-3">
          <p
            translate="no"
            className="notranslate text-center font-serif text-[clamp(3.2rem,11.5vw,10.5rem)] font-bold leading-[0.86] tracking-[-0.04em] text-white/[0.055]"
          >
            affinitystudio
          </p>
        </div>
      </div>
    </footer>
  );
}
