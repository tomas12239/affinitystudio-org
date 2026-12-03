import { ArrowUpRight, Play } from "lucide-react";
import type { BrandVideoCtaContent } from "@/components/blocks/brand-video-sections/types";

export default function BrandVideoStudioCta({
  content,
  generatorHref,
}: {
  content: BrandVideoCtaContent;
  generatorHref: `#${string}`;
}) {
  if (!content.enabled || !content.title || !content.button_label) return null;

  return (
    <section className="bg-black px-4 pb-16 text-white sm:px-6 sm:pb-20 lg:px-8 lg:pb-24">
      <div className="landing-wide-shell">
        <div className="relative overflow-hidden rounded-[1.8rem] border border-emerald-300/25 bg-[#06150f] px-5 py-11 sm:px-10 sm:py-14 lg:px-16 lg:py-16">
          <div
            className="pointer-events-none absolute -right-20 -top-28 size-80 rounded-full border border-emerald-300/15"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -right-8 -top-16 size-52 rounded-full border border-emerald-300/10"
            aria-hidden="true"
          />
          <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <div className="max-w-4xl">
              {content.eyebrow && (
                <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
                  <span>{content.eyebrow}</span>
                </p>
              )}
              <h2 className="mt-3 text-balance text-3xl font-black leading-[1] tracking-[-0.04em] sm:text-4xl lg:text-5xl">
                <span>{content.title}</span>
              </h2>
              {content.description && (
                <p className="mt-4 max-w-3xl text-sm leading-6 text-emerald-50/55 sm:text-base sm:leading-7">
                  <span>{content.description}</span>
                </p>
              )}
            </div>
            <a
              href={generatorHref}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-emerald-300 px-6 text-sm font-black text-[#03110b] transition hover:bg-emerald-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-100 sm:w-auto"
            >
              <Play className="size-4 fill-current" aria-hidden="true" />
              <span>{content.button_label}</span>
              <ArrowUpRight className="size-4" aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
