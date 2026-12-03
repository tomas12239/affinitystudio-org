import {
  Camera,
  Clapperboard,
  Image,
  RefreshCw,
  SlidersHorizontal,
  Smartphone,
} from "lucide-react";
import type { DolaAIVideoSectionContent } from "./types";

const featureIcons = [
  Clapperboard,
  Image,
  Camera,
  SlidersHorizontal,
  Smartphone,
  RefreshCw,
];

export default function DolaAIVideoFeatures({
  content,
}: {
  content: DolaAIVideoSectionContent;
}) {
  if (!content.title && content.items.length === 0) return null;

  return (
    <section className="bg-[#06100d] px-4 py-16 text-white sm:px-6 sm:py-20 lg:px-8 lg:py-24">
      <div className="landing-wide-shell">
        <div className="grid gap-10 lg:grid-cols-[0.72fr_1.28fr] lg:gap-14">
          <div className="lg:sticky lg:top-24 lg:self-start">
            {content.eyebrow && (
              <p className="text-xs font-black uppercase tracking-[0.2em] text-emerald-300">
                {content.eyebrow}
              </p>
            )}
            {(content.title || content.title_accent) && (
              <h2 className="mt-4 text-balance text-4xl font-black leading-[0.95] tracking-[-0.03em] text-white md:text-6xl">
                {content.title}{" "}
                {content.title_accent && (
                  <span className="text-emerald-300">{content.title_accent}</span>
                )}
              </h2>
            )}
            {content.description && (
              <p className="mt-4 max-w-xl text-lg leading-8 text-slate-400">
                {content.description}
              </p>
            )}
          </div>

          <div className="border-l border-emerald-200/15 pl-4 sm:pl-8">
            {content.items.map((item, index) => {
              const Icon = featureIcons[index] || Clapperboard;
              return (
                <article
                  key={`${item.title}-${index}`}
                  className="group relative border-b border-white/10 py-7 first:pt-0 last:border-b-0 last:pb-0 sm:py-9"
                >
                  <span className="absolute -left-[1.34rem] top-8 size-2.5 rounded-full border-2 border-[#06100d] bg-emerald-300 shadow-[0_0_0_1px_rgba(110,231,183,0.35)] sm:-left-[2.34rem] sm:top-10" />
                  <div className="flex gap-4 sm:gap-6">
                    <div className="grid size-11 shrink-0 place-items-center rounded-2xl border border-emerald-200/15 bg-emerald-300/[0.07] text-emerald-200 sm:size-14">
                      <Icon className="size-5 sm:size-6" />
                    </div>
                    <div>
                      {content.item_label && (
                        <p className="mb-2 text-[10px] font-black uppercase tracking-[0.22em] text-emerald-300/60">
                          {content.item_label}{" "}
                          {String(index + 1).padStart(2, "0")}
                        </p>
                      )}
                      <h3 className="text-lg font-black leading-tight">
                        {item.title}
                      </h3>
                      <p className="mt-3 max-w-2xl text-sm leading-7 text-slate-400">
                        {item.description}
                      </p>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
