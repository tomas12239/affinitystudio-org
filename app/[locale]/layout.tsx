import "@/app/globals.css";

import { getMessages, getTranslations } from "next-intl/server";
import { AppContextProvider } from "@/contexts/app";
import {
  Plus_Jakarta_Sans as FontSans,
  Fraunces as FontSerif,
  Noto_Sans_Arabic as FontArabic,
} from "next/font/google";
import { Metadata } from "next";
import { NextAuthSessionProvider } from "@/auth/session";
import { NextIntlClientProvider } from "next-intl";
import { ThemeProvider } from "@/providers/theme";
import { cn } from "@/lib/utils";
import {
  isRtlLocale,
  locales,
  localeNames,
  normalizeLocale,
} from "@/i18n/locale";
import Script from "next/script";
import { BASE_URL, SITE_EMAIL, SITE_NAME } from "@/lib/seo";
import ClientLayout from "@/components/layout/client-layout";
import { getCountryFromCloudflare } from "@/lib/cloudflare-country";
import { isEuropeanCountry } from "@/lib/eu-country-check";

const fontSans = FontSans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const fontSerif = FontSerif({
  subsets: ["latin"],
  weight: ["600", "700"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

const fontArabic = FontArabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  let locale = "en";
  try {
    const p = await params;
    locale = p?.locale || "en";
  } catch {}
  const baseUrl = (process.env.NEXT_PUBLIC_BASE_URL || BASE_URL).replace(
    /\/+$/,
    "",
  );
  const metaT = await getTranslations("metadata");
  const defaultTitle = metaT("title");
  const description = metaT("description");

  return {
    title: {
      template: "%s",
      default: defaultTitle,
    },
    description,
    robots: {
      index: true,
      follow: true,
    },
    metadataBase: new URL(baseUrl),
    openGraph: {
      title: defaultTitle,
      description,
      siteName: SITE_NAME,
      locale,
      type: "website",
      images: [
        {
          url: `${baseUrl}/og-home.jpg`,
          width: 1200,
          height: 630,
          alt: defaultTitle,
        },
      ],
    },
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "any" },
        { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
        { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      ],
      apple: {
        url: "/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
      other: [
        {
          url: "/android-chrome-192x192.png",
          sizes: "192x192",
          type: "image/png",
        },
        {
          url: "/android-chrome-512x512.png",
          sizes: "512x512",
          type: "image/png",
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: defaultTitle,
      description,
      images: [`${baseUrl}/og-home.jpg`],
    },
  };
}

export default async function RootLayout({
  children,
  params,
}: Readonly<{
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  let locale = "en";
  try {
    const p = await params;
    locale = p?.locale || "en";
  } catch {}
  const messages = await getMessages();
  const metaT = await getTranslations("metadata");
  const description = metaT("description");

  const countryInfo = await getCountryFromCloudflare();
  const isEU = countryInfo ? isEuropeanCountry(countryInfo.country_code) : false;
  const baseUrl = (process.env.NEXT_PUBLIC_BASE_URL || BASE_URL).replace(
    /\/+$/,
    "",
  );

  const structuredData = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    "@id": `${baseUrl}/#website`,
    name: SITE_NAME,
    alternateName: "Affinity Studio",
    description,
    url: `${baseUrl}/`,
    publisher: { "@id": `${baseUrl}/#organization` },
    inLanguage: locales.map((lang) => ({
      "@type": "Language",
      name: localeNames[lang] || lang,
      alternateName: lang,
    })),
  };

  const organizationData = {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${baseUrl}/#organization`,
    name: SITE_NAME,
    description,
    url: `${baseUrl}/`,
    logo: `${baseUrl}/logo.svg`,
    image: `${baseUrl}/og-home.jpg`,
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer service",
      email: SITE_EMAIL,
    },
  };

  const serviceData = {
    "@context": "https://schema.org",
    "@type": "Service",
    "@id": `${baseUrl}/#service`,
    name: "Affinity Studio AI Photo Editor",
    description,
    url: `${baseUrl}/`,
    provider: {
      "@type": "Organization",
      "@id": `${baseUrl}/#organization`,
      name: SITE_NAME,
      url: `${baseUrl}/`,
    },
    serviceType: "Browser-based AI photo editing and image enhancement",
    areaServed: "Worldwide",
    availableLanguage: locales.map((lang) => localeNames[lang] || lang),
  };

  const safeLocale = normalizeLocale(locale);
  const dir = isRtlLocale(safeLocale) ? "rtl" : "ltr";

  return (
    <html
      lang={safeLocale}
      dir={dir}
      className="dark"
      data-site-surface="dark"
      data-site-theme="affinity-obsidian"
      style={{ colorScheme: "dark" }}
      suppressHydrationWarning
    >
      <head>
        <meta httpEquiv="Content-Language" content={locale} />
        <link rel="manifest" href="/site.webmanifest" />

        <Script
          src="https://accounts.google.com/gsi/client"
          strategy="afterInteractive"
        />

        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(structuredData).replace(/</g, "\\u003c"),
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationData).replace(/</g, "\\u003c"),
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(serviceData).replace(/</g, "\\u003c"),
          }}
        />
      </head>
      <body
        className={cn(
          "min-h-screen bg-[#050505] font-sans text-[#f5f2eb] antialiased selection:bg-[#a7f175] selection:text-[#0b0d0a]",
          fontSans.variable,
          fontSerif.variable,
          fontArabic.variable,
        )}
      >
        <NextIntlClientProvider messages={messages}>
          <NextAuthSessionProvider>
            <AppContextProvider>
              <ThemeProvider>
                <ClientLayout isEuropeanCountry={isEU}>
                  {children}
                </ClientLayout>
              </ThemeProvider>
            </AppContextProvider>
          </NextAuthSessionProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
