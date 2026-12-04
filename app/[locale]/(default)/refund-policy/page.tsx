import LegalPageShell from "@/components/sites/affinity-studio/legal-page-shell";
import copy from "@/i18n/messages/legal/refund-policy/en.json";
import { buildPageMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return buildPageMetadata({
    locale,
    pathname: "/refund-policy",
    title: copy.meta.title,
    description: copy.meta.description,
    ogImage: "/images/affinity-studio/og/refund-policy.jpg",
    index: true,
  });
}

export default function RefundPolicyPage() {
  return (
    <LegalPageShell
      pathname="/refund-policy"
      copy={copy}
      heroImage="/images/affinity-studio/og/refund-policy.jpg"
    />
  );
}
