import UploadSection from "@/components/blocks/upload-section";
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
  const copy = await loadToolCopy("ai-photo-enhancer", safeLocale);
  return buildPageMetadata({
    locale: safeLocale,
    pathname: "/ai-photo-enhancer",
    title: copy.meta.title,
    description: copy.meta.description,
    ogImage: "/images/affinity-studio/og/ai-photo-enhancer.jpg",
    index: true,
  });
}

export default async function AiPhotoEnhancerPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = normalizeLocale(locale);
  const copy = await loadToolCopy("ai-photo-enhancer", safeLocale);
  return (
    <ToolPageShell
      locale={safeLocale}
      copy={copy}
      workbench={
        <UploadSection
          embedded
          hideMediaTabs
          initialMedia="image"
          imageOnly
          redirectToCreateOnStart={false}
          workflowPreset="photo-enhancer"
          defaultComposerMode="edit"
        />
      }
    />
  );
}
