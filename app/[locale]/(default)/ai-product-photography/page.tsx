import UploadSection from "@/components/blocks/upload-section";
import StudioInnerToolView from "@/components/sites/affinity-studio/studio-inner-tool-view";
import { loadStudioInnerToolCopy } from "@/lib/i18n-loaders";
import { normalizeLocale } from "@/i18n/locale";
import { buildPageMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = normalizeLocale(locale);
  const copy = await loadStudioInnerToolCopy(
    "ai-product-photography",
    safeLocale,
  );
  return buildPageMetadata({
    locale: safeLocale,
    pathname: "/ai-product-photography",
    title: copy.metaTitle,
    description: copy.metaDescription,
    ogImage: copy.ogImage,
    index: true,
  });
}

export default async function AiProductPhotographyPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const safeLocale = normalizeLocale(locale);
  const copy = await loadStudioInnerToolCopy(
    "ai-product-photography",
    safeLocale,
  );
  return (
    <StudioInnerToolView
      locale={safeLocale}
      copy={copy}
      variant="editorial-studio"
      workbench={
        <UploadSection
          embedded
          hideMediaTabs
          initialMedia="image"
          imageOnly
          redirectToCreateOnStart={false}
          initialPrompt={copy.defaultPrompt}
          initialAspectRatio="1:1"
          workflowPreset="product-studio"
          defaultComposerMode="edit"
        />
      }
    />
  );
}
