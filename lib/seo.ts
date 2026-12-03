import type { Metadata } from "next";
import { locales } from "@/i18n/locale";

const rawBaseUrl = (
  process.env.NEXT_PUBLIC_BASE_URL || "https://www.affinitystudio.org"
).replace(/\/+$/, "");

export const BASE_URL =
  process.env.NODE_ENV === "production" && /^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(rawBaseUrl)
    ? "https://www.affinitystudio.org"
    : rawBaseUrl;

export const SITE_NAME = "AffinityStudio";
export const SITE_BRAND_LABEL = "Affinity Studio";
export const SITE_DOMAIN = "affinitystudio.org";
export const SITE_EMAIL = "support@affinitystudio.org";
export const SITE_AUTHOR = "AffinityStudio Team";
export const SITE_TITLE = "Affinity Studio — AI Photo Editor Online";
export const SITE_DESCRIPTION =
  "Edit photos online with Affinity Studio, an independent browser AI photo editor for prompt retouching, clean background cutouts, object erasure, and 4K upscaling.";
export const SITE_OG_IMAGE = `${BASE_URL}/og-home.jpg`;

export function buildCanonical(locale: string, pathname: string = ""): string {
  const cleanPath = pathname.replace(/^\/+|\/+$/g, "");
  let url = BASE_URL;
  if (locale !== "en") url += `/${locale}`;
  if (cleanPath) url += `/${cleanPath}`;
  return `${url}/`;
}

export function buildHreflang(pathname: string = ""): Record<string, string> {
  const cleanPath = pathname.replace(/^\/+|\/+$/g, "");
  const langs: Record<string, string> = {};
  locales.forEach((locale) => {
    langs[locale] = buildCanonical(locale, cleanPath);
  });
  langs["x-default"] = buildCanonical("en", cleanPath);
  return langs;
}

export function buildPageMetadata(options: {
  locale?: string;
  pathname?: string;
  title: string;
  description: string;
  ogImage?: string;
  index?: boolean;
}): Metadata {
  const locale = options.locale || "en";
  const pathname = options.pathname || "";
  const canonicalUrl = buildCanonical(locale, pathname);
  const imageUrl = options.ogImage
    ? options.ogImage.startsWith("http")
      ? options.ogImage
      : `${BASE_URL}${options.ogImage.startsWith("/") ? "" : "/"}${options.ogImage}`
    : SITE_OG_IMAGE;

  return {
    title: options.title,
    description: options.description,
    robots: {
      index: options.index ?? true,
      follow: true,
    },
    metadataBase: new URL(BASE_URL),
    alternates: {
      canonical: canonicalUrl,
      languages: buildHreflang(pathname),
    },
    openGraph: {
      title: options.title,
      description: options.description,
      url: canonicalUrl,
      siteName: SITE_NAME,
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 630,
          alt: options.title,
        },
      ],
      locale,
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: options.title,
      description: options.description,
      images: [imageUrl],
    },
  };
}
