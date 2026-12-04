import LegalPageShell from "@/components/sites/affinity-studio/legal-page-shell";
import copy from "@/i18n/messages/legal/terms/en.json";
import { buildPageMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return buildPageMetadata({
    locale,
    pathname: "/terms-of-service",
    title: copy.meta.title,
    description: copy.meta.description,
    ogImage: "/images/affinity-studio/og/terms-of-service.jpg",
    index: true,
  });
}

export default function TermsOfServicePage() {
  return (
    <LegalPageShell
      pathname="/terms-of-service"
      copy={copy}
      heroImage="/images/affinity-studio/og/terms-of-service.jpg"
    />
  );
}
