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
  const copy = await loadToolCopy("ai-photo-upscaler", safeLocale);
  return buildPageMetadata({
    locale: safeLocale,
    pathname: "/ai-photo-upscaler",
    title: copy.meta.title,
    description: copy.meta.description,
    ogImage: "/images/affinity-studio/og/ai-photo-upscaler.jpg",
    index: true,
  });
}

export default async function AiPhotoUpscalerPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = normalizeLocale(locale);
  const copy = await loadToolCopy("ai-photo-upscaler", safeLocale);
  return (
    <ToolPageShell
      locale={safeLocale}
      copy={copy}
      workbench={<BrowserImageTool mode="upscale" />}
    />
  );
}
