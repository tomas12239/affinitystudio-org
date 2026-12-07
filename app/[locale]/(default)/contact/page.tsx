import Link from "next/link";
import { Check, ChevronRight, Clock, Mail } from "lucide-react";
import { buildCanonical, buildPageMetadata } from "@/lib/seo";
import { loadContactCopy } from "@/lib/i18n-loaders";
import { localizePath, normalizeLocale } from "@/i18n/locale";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = normalizeLocale(locale);
  const copy = await loadContactCopy(safeLocale);
  return buildPageMetadata({
    locale: safeLocale,
    pathname: "/contact",
    title: copy.meta.title,
    description: copy.meta.description,
    ogImage: "/images/affinity-studio/og/contact-support.jpg",
    index: true,
  });
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = normalizeLocale(locale);
  const copy = await loadContactCopy(safeLocale);
  const ui = copy.ui || {};
  const homeUrl = buildCanonical(safeLocale, "");
  const pageUrl = buildCanonical(safeLocale, "/contact");

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: ui.breadcrumbHome || "Home",
        item: homeUrl,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: ui.breadcrumbCurrent || "Contact",
        item: pageUrl,
      },
    ],
  };

  return (
    <div className="bg-[#050505] py-12 text-[#f5f2eb] sm:py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
      />

      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <nav
          aria-label="Breadcrumb"
          className="mb-6 flex items-center gap-1.5 text-xs text-[#9e9990]"
        >
          <Link
            href={localizePath(safeLocale, "/")}
            className="transition hover:text-white"
          >
            <span>Affinity Studio</span>
          </Link>
          <ChevronRight
            className="size-3.5 rtl:rotate-180"
            aria-hidden="true"
          />
          <span className="font-medium text-[#a7f175]">
            {ui.breadcrumbCurrent || "Contact"}
          </span>
        </nav>

        <header className="rounded-3xl border border-white/10 bg-[#141312] p-7 sm:p-10">
          <span className="inline-flex items-center rounded-full border border-[#a7f175]/30 bg-[#a7f175]/10 px-3.5 py-1 text-xs font-semibold text-[#a7f175]">
            <span>{copy.hero.badge}</span>
          </span>
          <h1 className="mt-4 font-serif text-4xl font-bold tracking-[-0.025em] text-white sm:text-5xl">
            <span>{copy.hero.h1}</span>
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-[#b8b3aa]">
            <span>{copy.hero.subtitle}</span>
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-4">
            <a
              href={`mailto:${copy.email}`}
              className="inline-flex items-center gap-2 rounded-xl bg-[#a7f175] px-5 py-3 text-sm font-bold text-[#0b0e09] transition hover:bg-[#baf690]"
            >
              <Mail className="size-4" aria-hidden="true" />
              <span translate="no" className="notranslate">
                {copy.email}
              </span>
            </a>
            <div className="inline-flex items-center gap-2 text-xs text-[#b3aea5] sm:text-sm">
              <Clock className="size-4 text-[#a7f175]" aria-hidden="true" />
              <span>{copy.hours}</span>
            </div>
          </div>
        </header>

        <figure className="mt-8 overflow-hidden rounded-3xl border border-white/10 bg-[#121110]">
          <img
            src="/images/affinity-studio/og/contact-support.jpg"
            alt={
              ui.heroImageAlt ||
              "Affinity Studio direct support channels and response SLA"
            }
            width={1200}
            height={630}
            className="h-auto w-full object-cover"
          />
        </figure>

        {/* Triage Channels */}
        <section aria-label={ui.channelsTitle || "Support Channels"} className="mt-10">
          <h2 className="font-serif text-2xl font-bold text-white sm:text-3xl">
            <span>{ui.channelsTitle || "How we route support requests"}</span>
          </h2>
          <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-3">
            {copy.channels.map((ch) => (
              <article
                key={ch.title}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#0e0d0c] p-6"
              >
                <div>
                  <span className="inline-block rounded-full bg-[#a7f175]/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#a7f175]">
                    {ch.tag}
                  </span>
                  <h3 className="mt-3 font-serif text-xl font-bold text-white">
                    <span>{ch.title}</span>
                  </h3>
                  <p className="mt-2.5 text-sm leading-6 text-[#b3aea5]">
                    <span>{ch.description}</span>
                  </p>
                </div>
                <p className="mt-4 border-t border-white/10 pt-3 font-mono text-xs text-[#d6d1c8]">
                  <span>{ch.actionHint}</span>
                </p>
              </article>
            ))}
          </div>
        </section>

        {/* Ticket Checklist */}
        <section className="mt-10 rounded-3xl border border-[#dfd8cb] bg-[#ece7de] p-7 text-[#121110] sm:p-8">
          <h2 className="font-serif text-2xl font-bold text-[#121110]">
            <span>{copy.checklistTitle}</span>
          </h2>
          <ul className="mt-4 space-y-3 text-sm leading-6 text-[#383530] sm:text-base">
            {copy.checklistItems.map((item) => (
              <li key={item} className="flex items-start gap-2.5">
                <Check
                  className="mt-1 size-4 shrink-0 text-[#121110]"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* Quick Self-Help Links */}
        <section className="mt-10 rounded-2xl border border-white/10 bg-[#141312] p-6">
          <h2 className="font-serif text-xl font-bold text-white">
            <span>{ui.quickLinksTitle || "Quick policy & billing references"}</span>
          </h2>
          <p className="mt-1.5 text-sm leading-6 text-[#aba69d]">
            <span>
              {ui.quickLinksBody ||
                "Looking for our 7-day refund eligibility window, privacy deletion terms, or subscription pricing tiers? Review the relevant policy directly before writing."}
            </span>
          </p>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <Link
              href={localizePath(safeLocale, "/pricing/")}
              className="rounded-xl border border-white/10 bg-[#0b0a09] px-3.5 py-2 text-xs font-semibold text-[#e5e0d8] hover:border-[#a7f175]/50 hover:text-white"
            >
              <span>{ui.pricingLink || "Pricing & Credits"}</span>
            </Link>
            <Link
              href={localizePath(safeLocale, "/refund-policy/")}
              className="rounded-xl border border-white/10 bg-[#0b0a09] px-3.5 py-2 text-xs font-semibold text-[#e5e0d8] hover:border-[#a7f175]/50 hover:text-white"
            >
              <span>{ui.refundLink || "Refund Policy"}</span>
            </Link>
            <Link
              href={localizePath(safeLocale, "/privacy-policy/")}
              className="rounded-xl border border-white/10 bg-[#0b0a09] px-3.5 py-2 text-xs font-semibold text-[#e5e0d8] hover:border-[#a7f175]/50 hover:text-white"
            >
              <span>{ui.privacyLink || "Privacy Policy"}</span>
            </Link>
            <Link
              href={localizePath(safeLocale, "/terms-of-service/")}
              className="rounded-xl border border-white/10 bg-[#0b0a09] px-3.5 py-2 text-xs font-semibold text-[#e5e0d8] hover:border-[#a7f175]/50 hover:text-white"
            >
              <span>{ui.termsLink || "Terms of Service"}</span>
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
