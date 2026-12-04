import UploadSection from "@/components/blocks/upload-section";
import ToolPageShell from "@/components/sites/affinity-studio/tool-page-shell";
import copy from "@/i18n/messages/tools/ai-photo-enhancer/en.json";
import { buildPageMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return buildPageMetadata({
    locale,
    pathname: "/ai-photo-enhancer",
    title: copy.meta.title,
    description: copy.meta.description,
    ogImage: "/images/affinity-studio/og/ai-photo-enhancer.jpg",
    index: true,
  });
}

export default function AiPhotoEnhancerPage() {
  return (
    <ToolPageShell
      copy={copy}
      workbench={
        <UploadSection
          embedded
          hideMediaTabs
          initialMedia="image"
          imageOnly
          redirectToCreateOnStart={false}
        />
      }
    />
  );
}
