import Link from "next/link";
import { ArrowRight, ChevronRight } from "lucide-react";
import copy from "@/i18n/messages/about/en.json";
import { BASE_URL, buildPageMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return buildPageMetadata({
    locale,
    pathname: "/about",
    title: copy.meta.title,
    description: copy.meta.description,
    ogImage: "/images/affinity-studio/og/about-studio.jpg",
    index: true,
  });
}

export default function AboutPage() {
  const baseUrl = BASE_URL.replace(/\/+$/, "");
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${baseUrl}/` },
      {
        "@type": "ListItem",
        position: 2,
        name: "About",
        item: `${baseUrl}/about/`,
      },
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
          <Link href="/" className="hover:text-white transition">
            <span>Affinity Studio</span>
          </Link>
          <ChevronRight className="size-3.5" aria-hidden="true" />
          <span className="text-[#a7f175] font-medium">About</span>
        </nav>

        <header className="border-b border-white/10 pb-8">
          <span className="inline-flex items-center rounded-full border border-[#a7f175]/30 bg-[#a7f175]/10 px-3.5 py-1 text-xs font-semibold text-[#a7f175]">
            <span>{copy.hero.badge}</span>
          </span>
          <h1 className="mt-4 font-serif text-4xl font-bold tracking-[-0.025em] text-white sm:text-5xl">
            <span>{copy.hero.h1}</span>
          </h1>
          <p className="mt-4 text-base leading-7 text-[#b8b3aa]">
            <span>{copy.hero.subtitle}</span>
          </p>
        </header>

        <figure className="mt-8 overflow-hidden rounded-3xl border border-white/10 bg-[#121110]">
          <img
            src="/images/affinity-studio/og/about-studio.jpg"
            alt="Affinity Studio independent browser darkroom architecture"
            width={1200}
            height={630}
            className="h-auto w-full object-cover"
          />
        </figure>

        <section aria-label="At a Glance" className="mt-8">
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[#a7f175]">
            <span>At a Glance</span>
          </h2>
          <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {copy.glance.map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-white/10 bg-[#141312] p-5"
              >
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#9e9990]">
                  <span>{item.label}</span>
                </h3>
                <p className="mt-1.5 text-sm font-semibold text-white">
                  <span>{item.value}</span>
                </p>
              </div>
            ))}
          </div>
        </section>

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
                {section.paragraphs.map((p, idx) => (
                  <p key={idx}>
                    <span>{p}</span>
                  </p>
                ))}
              </div>
            </section>
          ))}
        </article>

        <div className="mt-12 flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-white/10 bg-[#141312] p-6 sm:p-8">
          <div>
            <h2 className="font-serif text-2xl font-bold text-white">
              <span>Ready to test the browser workbench?</span>
            </h2>
            <p className="mt-1 text-sm text-[#aba69d]">
              <span>
                Open Pixel Lab or run a prompt edit with zero desktop setup.
              </span>
            </p>
          </div>
          <Link
            href="/#studio"
            className="inline-flex items-center gap-2 rounded-xl bg-[#a7f175] px-5 py-3 text-sm font-bold text-[#0b0e09] hover:bg-[#baf690]"
          >
            <span>Open Affinity Studio</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
