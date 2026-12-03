"use client";

import { ChevronDown, ChevronUp, Copy, Check } from "lucide-react";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";

interface FAQItem {
  question: string;
  answer: string;
}

export default function PricingFAQ() {
  const t = useTranslations('pricing_faq');
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);

const supportEmail = "support@affinitystudio.org";

  const rawQuestions = t.raw('questions');
  const faqs: FAQItem[] = Array.isArray(rawQuestions) ? rawQuestions : [];

  const toggleFAQ = (index: number) => {
    setOpenIndex(openIndex === index ? null : index);
  };

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(supportEmail);
      setCopied(true);
      toast.success(t("copy_success"));
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      toast.error(t("copy_error"));
    }
  };

  if (!faqs || faqs.length === 0) {
    return null;
  }

  return (
    <section className="py-16 relative overflow-hidden bg-background">
      <div className="absolute inset-0 hero-gradient opacity-90"></div>
      <div className="absolute inset-0 bg-gradient-to-br from-amber-200/5 via-transparent to-yellow-200/5"></div>
      <div className="container">
        <div className="mx-auto mb-12 text-center max-w-3xl relative z-10">
          <h2 className="mb-4 text-3xl md:text-4xl lg:text-5xl font-bold text-primary">
            {t('title')}
          </h2>
          <p className="text-foreground text-lg lg:text-xl leading-relaxed">
            {t('description')}
          </p>
        </div>
        
        <div className="max-w-4xl mx-auto relative z-10">
          <div className="space-y-4">
            {faqs.map((faq, index) => (
              <div
                key={index}
                className="border border-border rounded-lg overflow-hidden bg-card shadow-sm hover:shadow-md transition-shadow duration-200"
              >
                <button
                  className="w-full px-6 py-4 text-left flex justify-between items-center hover:bg-accent transition-colors duration-200"
                  onClick={() => toggleFAQ(index)}
                  aria-expanded={openIndex === index}
                  aria-controls={`faq-answer-${index}`}
                >
                  <h3 className="text-lg font-semibold text-foreground pr-4">
                    {faq.question}
                  </h3>
                  <div className="flex-shrink-0">
                    {openIndex === index ? (
                      <ChevronUp className="h-5 w-5 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="h-5 w-5 text-muted-foreground" />
                    )}
                  </div>
                </button>
                
                {openIndex === index && (
                  <div
                    id={`faq-answer-${index}`}
                    className="px-6 pb-4 pt-0"
                  >
                    <div className="prose max-w-none">
                      <p className="text-muted-foreground leading-relaxed">
                        {faq.answer}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Contact Support Section */}
        <div className="max-w-4xl mx-auto mt-12 text-center relative z-10">
          <div className="bg-card rounded-xl p-8 border border-border">
            <h3 className="text-xl font-semibold text-foreground mb-2">
              {t('support.title')}
            </h3>
            <p className="text-muted-foreground mb-4">
              {t('support.description')}
            </p>
            <div className="flex items-center justify-center gap-4 flex-wrap">
              <div className="inline-flex items-center gap-3 bg-card px-4 py-3 rounded-lg border border-border text-foreground font-mono text-lg">
                {supportEmail}
              </div>
              <button
                onClick={copyEmail}
                className="inline-flex items-center gap-2 px-4 py-3 bg-primary text-primary-foreground font-semibold rounded-lg hover:bg-primary/90 transition-colors duration-200"
              >
                {copied ? (
                  <>
                    <Check className="h-4 w-4" />
                    <span>{t("copied")}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    <span>{t("copy")}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
