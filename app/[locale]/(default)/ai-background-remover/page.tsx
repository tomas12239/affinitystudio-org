import BrowserImageTool from "@/components/blocks/browser-image-tools";
import ToolPageShell from "@/components/sites/affinity-studio/tool-page-shell";
import { loadToolCopy } from "@/lib/i18n-loaders";
import { normalizeLocale } from "@/i18n/locale";
import { buildPageMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = normalizeLocale(locale);
  const copy = await loadToolCopy("ai-background-remover", safeLocale);
  return buildPageMetadata({
    locale: safeLocale,
    pathname: "/ai-background-remover",
    title: copy.meta.title,
    description: copy.meta.description,
    ogImage: "/images/affinity-studio/og/ai-background-remover.jpg",
    index: true,
  });
}

export default async function AiBackgroundRemoverPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = normalizeLocale(locale);
  const copy = await loadToolCopy("ai-background-remover", safeLocale);
  return (
    <ToolPageShell
      locale={safeLocale}
      copy={copy}
      workbench={<BrowserImageTool mode="background" />}
    />
  );
}
