import { Check } from "lucide-react";
import type { BrandVideoSectionContent } from "./types";

export default function BrandVideoWorkflow({
  content,
}: {
  content: BrandVideoSectionContent;
}) {
  if (!content.enabled || !content.title || content.items.length === 0) {
    return null;
  }

  return (
    <section className="relative overflow-hidden bg-black px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/30 to-transparent" aria-hidden="true" />
      <div className="landing-wide-shell">
        <header className="mx-auto max-w-5xl text-center">
          {content.eyebrow && (
            <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
              <span>{content.eyebrow}</span>
            </p>
          )}
          <h2 className="mt-3 text-balance text-3xl font-black leading-[1] tracking-[-0.04em] sm:text-4xl lg:text-5xl">
            <span>{content.title}</span>
          </h2>
          {content.description && (
            <p className="mx-auto mt-4 max-w-3xl text-sm leading-6 text-slate-400 sm:text-base sm:leading-7">
              <span>{content.description}</span>
            </p>
          )}
        </header>

        <ol className="relative mx-auto mt-10 grid max-w-6xl gap-4 md:grid-cols-2 lg:grid-cols-4">
          <div className="pointer-events-none absolute left-[12.5%] right-[12.5%] top-7 hidden h-px bg-gradient-to-r from-transparent via-emerald-300/35 to-transparent lg:block" aria-hidden="true" />
          {content.items.map((item, index) => (
            <li key={`${item.title}-${index}`} className="relative rounded-[1.4rem] border border-white/10 bg-[#06100c] p-5 sm:p-6">
              <div className="relative z-10 flex size-14 items-center justify-center rounded-full border border-emerald-300/30 bg-[#07140f] text-sm font-black text-emerald-300 shadow-[0_0_30px_rgba(52,211,153,.08)]">
                <span>{String(index + 1).padStart(2, "0")}</span>
              </div>
              {item.label && (
                <p className="mt-7 text-[0.68rem] font-black uppercase tracking-[0.17em] text-emerald-300/70">
                  <span>{item.label}</span>
                </p>
              )}
              <h3 className="mt-2 text-lg font-black leading-tight tracking-[-0.025em] sm:text-xl">
                <span>{item.title}</span>
              </h3>
              <p className="mt-3 text-sm leading-6 text-slate-400">
                <span>{item.description}</span>
              </p>
              <Check className="mt-5 size-4 text-emerald-300/75" aria-hidden="true" />
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
