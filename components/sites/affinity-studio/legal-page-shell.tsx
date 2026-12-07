import Link from "next/link";
import { ChevronRight, Mail } from "lucide-react";
import { SITE_EMAIL, buildCanonical } from "@/lib/seo";
import { localizePath, normalizeLocale } from "@/i18n/locale";
import { loadLegalShared } from "@/lib/i18n-loaders";

export type LegalPageCopy = {
  meta: { title: string; description: string };
  h1: string;
  intro: string;
  glance: { label: string; value: string }[];
  sections: { heading: string; paragraphs: string[] }[];
};

export default async function LegalPageShell({
  locale = "en",
  pathname,
  copy,
  heroImage,
}: {
  locale?: string;
  pathname: string;
  copy: LegalPageCopy;
  heroImage?: string;
}) {
  const safeLocale = normalizeLocale(locale);
  const legalShared = await loadLegalShared(safeLocale);
  const homeUrl = buildCanonical(safeLocale, "");
  const pageUrl = buildCanonical(safeLocale, pathname);

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: legalShared.breadcrumbHome || "Home",
        item: homeUrl,
      },
      { "@type": "ListItem", position: 2, name: copy.h1, item: pageUrl },
    ],
  };

  return (
    <div className="bg-[#050505] py-12 text-[#f5f2eb] sm:py-16">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbLd) }}
      />

      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
        <nav
          aria-label="Breadcrumb"
          className="mb-6 flex items-center gap-1.5 text-xs text-[#9e9990]"
        >
          <Link
            href={localizePath(safeLocale, "/")}
            className="transition hover:text-white"
          >
            <span>{legalShared.breadcrumbBrand || "Affinity Studio"}</span>
          </Link>
          <ChevronRight
            className="size-3.5 rtl:rotate-180"
            aria-hidden="true"
          />
          <span className="font-medium text-[#a7f175]">{copy.h1}</span>
        </nav>

        <header className="border-b border-white/10 pb-8">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#a7f175]">
            <span>
              {legalShared.lastUpdatedLabel || "Last Updated:"}{" "}
              {legalShared.lastUpdated}
            </span>
          </p>
          <h1 className="mt-3 font-serif text-4xl font-bold tracking-[-0.025em] text-white sm:text-5xl">
            <span>{copy.h1}</span>
          </h1>
          <p className="mt-4 text-base leading-7 text-[#b8b3aa]">
            <span>{copy.intro}</span>
          </p>
        </header>

        {heroImage && (
          <figure className="mt-8 overflow-hidden rounded-3xl border border-white/10 bg-[#121110]">
            <img
              src={heroImage}
              alt={`${copy.h1} — ${legalShared.visualSummarySuffix || "AffinityStudio visual summary"}`}
              width={1200}
              height={630}
              className="h-auto w-full object-cover"
            />
          </figure>
        )}

        {/* At a Glance Cards */}
        <section aria-label={legalShared.atAGlanceLabel} className="mt-8">
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[#a7f175]">
            <span>{legalShared.atAGlanceLabel}</span>
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {copy.glance.map((card) => (
              <div
                key={card.label}
                className="rounded-2xl border border-white/10 bg-[#141312] p-5"
              >
                <h3 className="text-sm font-bold text-white">
                  <span>{card.label}</span>
                </h3>
                <p className="mt-1.5 text-sm leading-6 text-[#b3aea5]">
                  <span>{card.value}</span>
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Full Policy Sections */}
        <article className="mt-10 space-y-8">
          {copy.sections.map((section) => (
            <section
              key={section.heading}
              className="rounded-2xl border border-white/[0.08] bg-[#0e0d0c] p-6 sm:p-7"
            >
              <h2 className="font-serif text-2xl font-bold text-white">
                <span>{section.heading}</span>
              </h2>
              <div className="mt-3 space-y-3 text-sm leading-7 text-[#c8c3ba] sm:text-base">
                {section.paragraphs.map((para, idx) => (
                  <p key={idx}>
                    <span>{para}</span>
                  </p>
                ))}
              </div>
            </section>
          ))}
        </article>

        {/* Cross-policy navigation + direct support */}
        <aside className="mt-12 rounded-3xl border border-white/10 bg-[#141312] p-6 sm:p-7">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-serif text-xl font-bold text-white">
                <span>{legalShared.relatedTitle}</span>
              </h2>
              <p className="mt-1 text-sm text-[#aba69d]">
                <span>
                  {legalShared.needClarification ||
                    "Need clarification? Write directly to our support team."}
                </span>
              </p>
            </div>
            <a
              href={`mailto:${SITE_EMAIL}`}
              className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-[#a7f175] px-4 py-2.5 text-sm font-bold text-[#0b0e09] hover:bg-[#baf690]"
            >
              <Mail className="size-4" aria-hidden="true" />
              <span translate="no" className="notranslate">
                {SITE_EMAIL}
              </span>
            </a>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            {legalShared.links.map((l) => (
              <Link
                key={l.href}
                href={localizePath(safeLocale, l.href)}
                className="rounded-xl border border-white/10 bg-[#0b0a09] px-3.5 py-2 text-xs font-semibold text-[#d6d1c8] transition hover:border-[#a7f175]/50 hover:text-white"
              >
                <span>{l.label}</span>
              </Link>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}
