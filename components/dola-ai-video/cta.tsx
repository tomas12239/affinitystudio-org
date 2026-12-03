import { ArrowUpRight, Sparkles } from "lucide-react";
import type { DolaAIVideoCtaContent } from "./types";

export default function DolaAIVideoCta({
  content,
}: {
  content: DolaAIVideoCtaContent;
}) {
  if (!content.title || !content.button) return null;

  return (
    <section
      aria-labelledby="dola-ai-video-cta-title"
      className="relative overflow-hidden bg-[#020706] px-4 pb-20 pt-8 text-white sm:px-6 sm:pb-24 sm:pt-10 lg:px-8 lg:pb-28"
    >
      <div className="landing-wide-shell">
        <div className="relative isolate overflow-hidden rounded-[1.6rem] border border-emerald-200/15 bg-[#07130e] px-5 py-12 text-center shadow-[0_28px_90px_rgba(0,0,0,0.35)] sm:px-10 sm:py-16 lg:py-20">
          <div className="pointer-events-none absolute inset-0 -z-20 bg-[radial-gradient(circle_at_50%_0%,rgba(52,211,153,0.24),transparent_46%),linear-gradient(135deg,#07130e,#020504)]" />
          <div className="pointer-events-none absolute inset-0 -z-10 opacity-25 [background-image:linear-gradient(rgba(110,231,183,0.06)_1px,transparent_1px),linear-gradient(90deg,rgba(110,231,183,0.06)_1px,transparent_1px)] [background-size:34px_34px]" />

          <p className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
            <Sparkles className="size-4" aria-hidden="true" />
            <span>{content.eyebrow}</span>
          </p>
          <h2
            id="dola-ai-video-cta-title"
            className="mx-auto mt-4 max-w-4xl text-balance text-4xl font-black leading-[0.95] tracking-[-0.03em] sm:text-5xl lg:text-6xl"
          >
            {content.title}
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-emerald-50/55 sm:text-lg sm:leading-8">
            {content.description}
          </p>
          <a
            href="#dola-ai-video-generator"
            className="mt-8 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-emerald-300 px-6 py-3 text-center text-base font-black text-emerald-950 shadow-[0_16px_40px_rgba(52,211,153,0.2)] transition hover:-translate-y-0.5 hover:bg-emerald-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-200 focus-visible:ring-offset-2 focus-visible:ring-offset-[#07130e] sm:w-auto"
          >
            <span>{content.button}</span>
            <ArrowUpRight className="size-4.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}
