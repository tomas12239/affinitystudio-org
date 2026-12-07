import LegalPageShell from "@/components/sites/affinity-studio/legal-page-shell";
import { loadLegalDocCopy } from "@/lib/i18n-loaders";
import { normalizeLocale } from "@/i18n/locale";
import { buildPageMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = normalizeLocale(locale);
  const copy = await loadLegalDocCopy("terms", safeLocale);
  return buildPageMetadata({
    locale: safeLocale,
    pathname: "/terms-of-service",
    title: copy.meta.title,
    description: copy.meta.description,
    ogImage: "/images/affinity-studio/og/terms-of-service.jpg",
    index: true,
  });
}

export default async function TermsOfServicePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = normalizeLocale(locale);
  const copy = await loadLegalDocCopy("terms", safeLocale);
  return (
    <LegalPageShell
      locale={safeLocale}
      pathname="/terms-of-service"
      copy={copy}
      heroImage="/images/affinity-studio/og/terms-of-service.jpg"
    />
  );
}
