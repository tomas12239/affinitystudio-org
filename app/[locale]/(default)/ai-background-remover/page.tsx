import BrowserImageTool from "@/components/blocks/browser-image-tools";
import ToolPageShell from "@/components/sites/affinity-studio/tool-page-shell";
import copy from "@/i18n/messages/tools/ai-background-remover/en.json";
import { buildPageMetadata } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return buildPageMetadata({
    locale,
    pathname: "/ai-background-remover",
    title: copy.meta.title,
    description: copy.meta.description,
    ogImage: "/images/affinity-studio/og/ai-background-remover.jpg",
    index: true,
  });
}

export default function AiBackgroundRemoverPage() {
  return (
    <ToolPageShell
      copy={copy}
      workbench={<BrowserImageTool mode="background" />}
    />
  );
}
