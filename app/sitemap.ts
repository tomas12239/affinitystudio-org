import { MetadataRoute } from "next";
import { locales } from "@/i18n/locale";
import { buildCanonical, buildHreflang } from "@/lib/seo";
import { PHASE_ONE_PUBLIC_PATHS } from "@/lib/phase-one-routes";

// Authoritative release dates per route group (preserves existing page dates)
const CONTENT_LAST_MODIFIED = "2026-12-07";
const WAVE2_INNER_PAGES = new Set<string>([
  "/ai-product-photography",
  "/ai-vector-generator",
]);
const WAVE2_LAST_MODIFIED = "2026-12-09";

export default function sitemap(): MetadataRoute.Sitemap {
  const entries: MetadataRoute.Sitemap = [];

  for (const pathname of PHASE_ONE_PUBLIC_PATHS) {
    const cleanPath = pathname === "/" ? "" : pathname;
    const languages = buildHreflang(cleanPath);
    const lastModified = WAVE2_INNER_PAGES.has(pathname)
      ? WAVE2_LAST_MODIFIED
      : CONTENT_LAST_MODIFIED;

    for (const locale of locales) {
      entries.push({
        url: buildCanonical(locale, cleanPath),
        lastModified,
        alternates: {
          languages,
        },
      });
    }
  }

  return entries;
}
