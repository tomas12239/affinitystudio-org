import LegalPageShell from "@/components/sites/affinity-studio/legal-page-shell";
import copy from "@/i18n/messages/legal/privacy/en.json";
import { buildPageMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return buildPageMetadata({
    locale,
    pathname: "/privacy-policy",
    title: copy.meta.title,
    description: copy.meta.description,
    ogImage: "/images/affinity-studio/og/privacy-policy.jpg",
    index: true,
  });
}

export default function PrivacyPolicyPage() {
  return (
    <LegalPageShell
      pathname="/privacy-policy"
      copy={copy}
      heroImage="/images/affinity-studio/og/privacy-policy.jpg"
    />
  );
}
