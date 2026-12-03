import { BASE_URL, SITE_EMAIL, SITE_NAME } from "@/lib/seo";
import en from "@/i18n/messages/en.json";
import bgTool from "@/i18n/messages/tools/ai-background-remover/en.json";
import objTool from "@/i18n/messages/tools/ai-object-remover/en.json";
import upTool from "@/i18n/messages/tools/ai-photo-upscaler/en.json";
import enhTool from "@/i18n/messages/tools/ai-photo-enhancer/en.json";
import aboutCopy from "@/i18n/messages/about/en.json";
import refundCopy from "@/i18n/messages/legal/refund-policy/en.json";

export const dynamic = "force-dynamic";

export function GET() {
  const base = BASE_URL.replace(/\/+$/, "");
  const tools = [bgTool, objTool, upTool, enhTool];

  const toolBlocks = tools
    .map((tool) => {
      const steps = tool.steps.items
        .map((s) => `  ${s.number}. ${s.title}: ${s.description}`)
        .join("\n");
      const faqs = tool.faq
        .map((f) => `  - Q: ${f.question}\n    A: ${f.answer}`)
        .join("\n");
      return `### ${tool.hero.h1} (${base}/${tool.slug}/)\n\n${tool.hero.subtitle}\n\nSteps:\n${steps}\n\nLimits:\n${tool.limits.points.map((p) => `  - ${p}`).join("\n")}\n\nFAQ:\n${faqs}`;
    })
    .join("\n\n");

  const homeFaqs = en.affinityHome.faqSection.items
    .map((f) => `- Q: ${f.question}\n  A: ${f.answer}`)
    .join("\n");

  const aboutBlocks = aboutCopy.sections
    .map((s) => `### ${s.heading}\n\n${s.paragraphs.join("\n\n")}`)
    .join("\n\n");

  const refundBlocks = refundCopy.sections
    .map((s) => `### ${s.heading}\n\n${s.paragraphs.join("\n\n")}`)
    .join("\n\n");

  const body = `# ${SITE_NAME} — Full Product & Documentation Archive

- Canonical Domain: ${base}/
- Support Email: ${SITE_EMAIL}
- Summary: ${en.metadata.description}
- Independent Service Notice: AffinityStudio (affinitystudio.org) is an independent browser-based AI photo editor and is not affiliated with Serif (Europe) Ltd. or Canva Pty Ltd.

## Public Sitemap Directory

- ${base}/ — Affinity Studio AI Photo Editor Homepage & Unified Workbench
- ${base}/ai-background-remover/ — AI Background Remover Online
- ${base}/ai-object-remover/ — AI Object & Watermark Remover Online
- ${base}/ai-photo-upscaler/ — AI Photo Upscaler 4K Online
- ${base}/ai-photo-enhancer/ — AI Photo Enhancer Online
- ${base}/pricing/ — Plans, Subscriptions & Credit Packs
- ${base}/about/ — About AffinityStudio
- ${base}/contact/ — Customer Support & Billing Contact
- ${base}/privacy-policy/ — Privacy Policy (GDPR/CCPA)
- ${base}/terms-of-service/ — Terms of Service
- ${base}/refund-policy/ — Refund Policy (7-Day Eligibility & 4-Step Process)
- ${base}/cookie-policy/ — Cookie Policy

## Studio Tools Reference

${toolBlocks}

## Homepage FAQ

${homeFaqs}

## About AffinityStudio

${aboutBlocks}

## Refund Policy Summary

${refundBlocks}
`;

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
    },
  });
}
