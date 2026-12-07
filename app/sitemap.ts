import { MetadataRoute } from "next";
import { locales } from "@/i18n/locale";
import { buildCanonical, buildHreflang } from "@/lib/seo";
import { PHASE_ONE_PUBLIC_PATHS } from "@/lib/phase-one-routes";

// Authoritative release date of current 15-locale static & localized content
const CONTENT_LAST_MODIFIED = "2026-12-07";

export default function sitemap(): MetadataRoute.Sitemap {
  const entries: MetadataRoute.Sitemap = [];

  for (const pathname of PHASE_ONE_PUBLIC_PATHS) {
    const cleanPath = pathname === "/" ? "" : pathname;
    const languages = buildHreflang(cleanPath);

    for (const locale of locales) {
      entries.push({
        url: buildCanonical(locale, cleanPath),
        lastModified: CONTENT_LAST_MODIFIED,
        alternates: {
          languages,
        },
      });
    }
  }

  return entries;
}
