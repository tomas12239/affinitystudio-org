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
  const copy = await loadLegalDocCopy("refund-policy", safeLocale);
  return buildPageMetadata({
    locale: safeLocale,
    pathname: "/refund-policy",
    title: copy.meta.title,
    description: copy.meta.description,
    ogImage: "/images/affinity-studio/og/refund-policy.jpg",
    index: true,
  });
}

export default async function RefundPolicyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = normalizeLocale(locale);
  const copy = await loadLegalDocCopy("refund-policy", safeLocale);
  return (
    <LegalPageShell
      locale={safeLocale}
      pathname="/refund-policy"
      copy={copy}
      heroImage="/images/affinity-studio/og/refund-policy.jpg"
    />
  );
}
