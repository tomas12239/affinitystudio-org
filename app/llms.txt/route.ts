import { BASE_URL, SITE_EMAIL, SITE_NAME } from "@/lib/seo";
import en from "@/i18n/messages/en.json";
import bgTool from "@/i18n/messages/tools/ai-background-remover/en.json";
import objTool from "@/i18n/messages/tools/ai-object-remover/en.json";
import upTool from "@/i18n/messages/tools/ai-photo-upscaler/en.json";
import enhTool from "@/i18n/messages/tools/ai-photo-enhancer/en.json";

export const dynamic = "force-dynamic";

export function GET() {
  const base = BASE_URL.replace(/\/+$/, "");
  const faqLines = en.affinityHome.faqSection.items
    .slice(0, 6)
    .map((item) => `- **${item.question}** ${item.answer}`)
    .join("\n");

  const body = `# ${SITE_NAME} (Affinity Studio — AI Photo Editor Online)

> ${en.metadata.description}

- Canonical URL: ${base}/
- Support Contact: ${SITE_EMAIL}
- Independence Notice: ${SITE_NAME} (affinitystudio.org) is an independent browser-based AI photo editor. It is not affiliated with, endorsed by, or sponsored by Serif (Europe) Ltd. or Canva Pty Ltd.

## Which page answers my question?

- Full AI photo editor workbench, Pixel Lab & overview: ${base}/
- Remove image backgrounds & export transparent PNG: ${base}/ai-background-remover/
- Erase wires, clutter, blemishes & unwanted objects: ${base}/ai-object-remover/
- Upscale photos 2x–4x up to 4K resolution: ${base}/ai-photo-upscaler/
- Enhance lighting, white balance & portrait tone via prompts: ${base}/ai-photo-enhancer/
- Free browser tools, Pro subscriptions & credit packs: ${base}/pricing/
- Architecture, privacy boundary & independence disclosure: ${base}/about/
- Direct customer support, billing & legal requests: ${base}/contact/

## Core Tools

- [${bgTool.hero.h1}](${base}/ai-background-remover/): ${bgTool.meta.description}
- [${objTool.hero.h1}](${base}/ai-object-remover/): ${objTool.meta.description}
- [${upTool.hero.h1}](${base}/ai-photo-upscaler/): ${upTool.meta.description}
- [${enhTool.hero.h1}](${base}/ai-photo-enhancer/): ${enhTool.meta.description}

## Methodology & Honest Boundaries

- Supported inputs: RGB JPG, PNG, and WebP up to 10 MB per upload.
- Client-side Pixel Lab (exposure, contrast, saturation, warmth, vignette, PNG export) runs locally in the browser with 0 credit cost.
- Cloud AI prompt editing, relighting, and super-resolution run over HTTPS using account credits with clear upfront pricing.
- Scope limits: Built for RGB web, commerce, and portrait workflows. Does not edit CMYK prepress separations, multi-page DTP books, or native desktop .af/.psd multi-layer archives.

## Key FAQ

${faqLines}

## Legal & Trust Policies

- [Privacy Policy](${base}/privacy-policy/)
- [Terms of Service](${base}/terms-of-service/)
- [Refund Policy](${base}/refund-policy/)
- [Cookie Policy](${base}/cookie-policy/)
- Full reference archive: ${base}/llms-full.txt
`;

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}
