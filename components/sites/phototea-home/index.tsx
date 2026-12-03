import { PersonalizedGallery } from "./personalized-gallery";
import type { AiPhotoEditorContent } from "@/components/blocks/ai-photo-editor-page/types";
import LazyHomePricing from "@/components/blocks/lazy-home-pricing";

import { CapabilitiesSection } from "./capabilities-section";
import { CommentsSection } from "./comments-section";
import { ExamplesSection } from "./examples-section";
import { FaqSection } from "./faq-section";
import { FinalCtaSection } from "./final-cta-section";
import { HowItWorksSection } from "./how-it-works-section";
import { RelatedSection } from "./related-section";
import { UseCasesSection } from "./use-cases-section";
import { WhySection } from "./why-section";

export default function AffinityStudioHomeSections({ locale, content }: { locale: string; content: AiPhotoEditorContent }) {
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: content.faq.questions.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };

  return (
    <main className="overflow-clip bg-[#07100d] font-sans text-[#0a0a0a]">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(faqSchema) }}
      />
      <PersonalizedGallery />
      <CapabilitiesSection content={content} />
      <ExamplesSection content={content} />
      <HowItWorksSection content={content} />
      <WhySection content={content} />
      <UseCasesSection content={content} />
      <CommentsSection content={content} />
      <RelatedSection content={content} locale={locale} />
      <LazyHomePricing />
      <FaqSection content={content} />
      <FinalCtaSection content={content} />
    </main>
  );
}
