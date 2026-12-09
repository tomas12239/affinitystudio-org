"use client";

import { useState } from "react";
import { ArrowUpRight, Check, Sparkles } from "lucide-react";
import { applyExamplePrompt } from "@/lib/example-prompt";

export type PromptCaseItem = {
  id: string;
  tag: string;
  title: string;
  image: string;
  alt: string;
  summary: string;
  prompt: string;
  aspectHint: string;
};

export default function PromptCaseGallery({
  items,
  variant,
  usePromptLabel,
  promptLoadedLabel,
}: {
  items: PromptCaseItem[];
  variant: "editorial-studio" | "atelier-blueprint";
  usePromptLabel: string;
  promptLoadedLabel: string;
}) {
  const [loadedId, setLoadedId] = useState<string | null>(null);

  const handleLoadPrompt = (item: PromptCaseItem) => {
    applyExamplePrompt({ media: "image", prompt: item.prompt });
    setLoadedId(item.id);
    window.setTimeout(() => {
      setLoadedId((cur) => (cur === item.id ? null : cur));
    }, 2400);
  };

  if (variant === "atelier-blueprint") {
    return (
      <div className="mt-10 space-y-6">
        {items.map((item, idx) => {
          const isLoaded = loadedId === item.id;
          const isReversed = idx % 2 === 1;
          return (
            <article
              key={item.id}
              className="overflow-hidden rounded-3xl border border-white/10 bg-[#0d0c0b] shadow-xl transition hover:border-[#a7f175]/40"
            >
              <div
                className={`flex flex-col lg:flex-row ${
                  isReversed ? "lg:flex-row-reverse" : ""
                }`}
              >
                <div className="relative overflow-hidden bg-[#141312] lg:w-7/12">
                  <img
                    src={item.image}
                    alt={item.alt}
                    width={1200}
                    height={750}
                    loading={idx === 0 ? "eager" : "lazy"}
                    className="aspect-[16/10] h-full w-full object-cover"
                  />
                </div>
                <div className="flex flex-col justify-between p-6 sm:p-8 lg:w-5/12">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center rounded-full border border-[#a7f175]/35 bg-[#a7f175]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#a7f175]">
                        <span>{item.tag}</span>
                      </span>
                      <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold text-[#c5c0b7]">
                        <span>{item.aspectHint}</span>
                      </span>
                    </div>
                    <h3 className="mt-4 font-serif text-2xl font-bold leading-snug text-white">
                      <span>{item.title}</span>
                    </h3>
                    <p className="mt-3 text-sm leading-6 text-[#b3aea5]">
                      <span>{item.summary}</span>
                    </p>
                    <p className="mt-4 rounded-2xl border border-white/10 bg-[#141312] p-3.5 font-mono text-xs leading-5 text-[#d6d1c8]">
                      <span>{item.prompt}</span>
                    </p>
                  </div>
                  <div className="mt-6">
                    <button
                      type="button"
                      onClick={() => handleLoadPrompt(item)}
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#a7f175] px-4 py-2.5 text-sm font-bold text-[#0b0e09] transition hover:bg-[#baf690] sm:w-auto"
                    >
                      <span className="inline-flex items-center gap-2">
                        {isLoaded ? (
                          <Check className="size-4 shrink-0" aria-hidden="true" />
                        ) : (
                          <Sparkles className="size-4 shrink-0" aria-hidden="true" />
                        )}
                        <span>{isLoaded ? promptLoadedLabel : usePromptLabel}</span>
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    );
  }

  return (
    <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3">
      {items.map((item, idx) => {
        const isLoaded = loadedId === item.id;
        return (
          <article
            key={item.id}
            className="flex flex-col justify-between overflow-hidden rounded-3xl border border-white/10 bg-[#0b0a09] shadow-xl transition hover:border-[#a7f175]/40"
          >
            <div>
              <div className="overflow-hidden border-b border-white/[0.08] bg-[#141312]">
                <img
                  src={item.image}
                  alt={item.alt}
                  width={1200}
                  height={750}
                  loading={idx === 0 ? "eager" : "lazy"}
                  className="aspect-[16/10] w-full object-cover"
                />
              </div>
              <div className="p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center rounded-full border border-[#a7f175]/30 bg-[#a7f175]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#a7f175]">
                    <span>{item.tag}</span>
                  </span>
                  <span className="text-[11px] font-semibold text-[#9e9990]">
                    <span>{item.aspectHint}</span>
                  </span>
                </div>
                <h3 className="mt-4 font-serif text-xl font-bold leading-snug text-white">
                  <span>{item.title}</span>
                </h3>
                <p className="mt-2.5 text-sm leading-6 text-[#aba69d]">
                  <span>{item.summary}</span>
                </p>
              </div>
            </div>
            <div className="px-6 pb-6 pt-1">
              <button
                type="button"
                onClick={() => handleLoadPrompt(item)}
                className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-[#a7f175]/40 bg-[#a7f175]/12 px-4 py-2.5 text-sm font-bold text-[#a7f175] transition hover:bg-[#a7f175] hover:text-[#0b0e09]"
              >
                <span className="inline-flex items-center gap-2">
                  {isLoaded ? (
                    <Check className="size-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{isLoaded ? promptLoadedLabel : usePromptLabel}</span>
                </span>
              </button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
