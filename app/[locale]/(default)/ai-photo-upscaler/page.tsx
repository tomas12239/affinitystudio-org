import BrowserImageTool from "@/components/blocks/browser-image-tools";
import ToolPageShell from "@/components/sites/affinity-studio/tool-page-shell";
import copy from "@/i18n/messages/tools/ai-photo-upscaler/en.json";
import { buildPageMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return buildPageMetadata({
    locale,
    pathname: "/ai-photo-upscaler",
    title: copy.meta.title,
    description: copy.meta.description,
    ogImage: "/images/affinity-studio/og/ai-photo-upscaler.jpg",
    index: true,
  });
}

export default function AiPhotoUpscalerPage() {
  return (
    <ToolPageShell
      copy={copy}
      workbench={<BrowserImageTool mode="upscale" />}
    />
  );
}
