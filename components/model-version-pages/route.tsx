import type { Metadata } from "next";
import { buildCanonical, buildHreflang, SITE_NAME, SITE_OG_IMAGE } from "@/lib/seo";
import ModelVersionPage from ".";
import { modelPages } from "./content";

type Slug = keyof typeof modelPages;

export function metadataFor(slug: Slug) {
  return async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
    const { locale } = await params;
    const content = modelPages[slug];
    const path = `/${slug}`;
    const canonical = buildCanonical(locale, path);
    return {
      title: content.title,
      description: content.description,
      alternates: { canonical, languages: buildHreflang(path) },
      robots: { index: true, follow: true },
      openGraph: { title: content.title, description: content.description, url: canonical, siteName: SITE_NAME, locale, type: "website", images: [{ url: SITE_OG_IMAGE, alt: content.title }] },
      twitter: { card: "summary_large_image", title: content.title, description: content.description, images: [SITE_OG_IMAGE] },
    };
  };
}

export async function renderModelPage(slug: Slug, params: Promise<{ locale: string }>) {
  const { locale } = await params;
  return <ModelVersionPage content={modelPages[slug]} locale={locale} canonical={buildCanonical(locale, `/${slug}`)} />;
}
