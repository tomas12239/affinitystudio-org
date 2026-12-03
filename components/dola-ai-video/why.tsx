import { Layers, ShieldCheck, Video, Wand2 } from "lucide-react";
import type { DolaAIVideoSectionContent } from "./types";

const reasonIcons = [Video, Layers, Wand2, ShieldCheck];

export default function DolaAIVideoWhy({
  content,
}: {
  content: DolaAIVideoSectionContent;
}) {
  if (!content.title && content.items.length === 0) return null;

  return (
    <section className="relative overflow-hidden bg-[#06100d] px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24">
      <div className="pointer-events-none absolute -left-28 top-1/3 size-80 rounded-full bg-emerald-500/10 blur-[110px]" />
      <div className="landing-wide-shell">
        <div className="grid gap-10 lg:grid-cols-[0.82fr_1.18fr] lg:items-end">
          <header>
            {content.eyebrow && (
              <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
                {content.eyebrow}
              </p>
            )}
            {(content.title || content.title_accent) && (
              <h2 className="mt-4 text-balance text-4xl font-black leading-[1.05] tracking-[-0.03em] text-white md:text-6xl">
                {content.title}{" "}
                {content.title_accent && (
                  <span className="text-emerald-300">{content.title_accent}</span>
                )}
              </h2>
            )}
          </header>
          {content.description && (
            <p className="max-w-2xl text-lg leading-8 text-slate-400 lg:justify-self-end">
              {content.description}
            </p>
          )}
        </div>

        <div className="mt-11 grid overflow-hidden rounded-[1.75rem] border border-white/10 bg-[linear-gradient(135deg,rgba(16,185,129,0.09),rgba(255,255,255,0.025)_48%,rgba(5,15,11,0.85))] shadow-[0_24px_80px_rgba(0,0,0,0.25)] md:grid-cols-2">
          {content.items.map((item, index) => {
            const Icon = reasonIcons[index] || ShieldCheck;
            return (
              <article
                key={`${item.title}-${index}`}
                className="group border-b border-white/10 p-6 last:border-b-0 odd:border-r-0 transition-colors hover:bg-emerald-300/[0.035] md:p-8 md:odd:border-r md:[&:nth-last-child(-n+2)]:border-b-0"
              >
                <div className="flex items-start gap-4">
                  <div className="grid size-11 shrink-0 place-items-center rounded-full border border-emerald-300/15 bg-emerald-300/10 text-emerald-300">
                    <Icon className="size-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black leading-tight text-white">
                      {item.title}
                    </h3>
                    <p className="mt-3 text-sm leading-7 text-slate-400">
                      {item.description}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
