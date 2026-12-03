"use client";

import Image from "next/image";
import { ArrowRight } from "lucide-react";
import { applyExamplePrompt } from "@/lib/example-prompt";

type ImageExampleCardProps = {
  className: string;
  title: string;
  category: string;
  alt: string;
  prompt: string;
  createLabel: string;
  imageUrl: string;
};

export default function ImageExampleCard({
  className,
  title,
  category,
  alt,
  prompt,
  createLabel,
  imageUrl,
}: ImageExampleCardProps) {
  return (
    <article
      data-image-example
      className={`group relative h-full overflow-hidden rounded-[1.1rem] border border-white/10 bg-[#07100c] shadow-[0_20px_60px_rgba(0,0,0,0.3)] transition duration-500 hover:-translate-y-1 hover:border-emerald-300/30 hover:shadow-[0_28px_80px_rgba(0,0,0,0.5)] sm:rounded-[1.4rem] ${className}`}
    >
      <button
        type="button"
        onClick={() => applyExamplePrompt({ media: "image", prompt })}
        aria-label={`${createLabel}: ${title}`}
        className="flex h-full w-full cursor-pointer flex-col text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-300"
      >
        <span className="relative min-h-0 flex-1 overflow-hidden">
          <Image
            src={imageUrl}
            alt={alt}
            fill
            sizes="(max-width: 639px) 50vw, (max-width: 1279px) 33vw, 25vw"
            className="object-cover transition duration-700 group-hover:scale-[1.035]"
          />
          <span
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/5 to-black/15"
            aria-hidden="true"
          />
          <span className="pointer-events-none absolute inset-x-0 bottom-0 z-10 p-3 sm:p-5">
            <span className="inline-flex rounded-full border border-white/15 bg-black/35 px-2 py-1 text-[0.55rem] font-black uppercase tracking-[0.14em] text-emerald-100/80 backdrop-blur-md sm:px-2.5 sm:text-[0.62rem]">
              {category}
            </span>
            <span className="mt-2 block text-sm font-black leading-tight tracking-[-0.025em] text-white sm:text-lg">
              {title}
            </span>
          </span>
        </span>

        <span className="flex h-11 shrink-0 items-center justify-center gap-2 border-t border-white/10 px-3 text-xs font-bold text-slate-400 transition group-hover:bg-white/[0.035] group-hover:text-emerald-300 sm:h-12 sm:text-sm">
          {createLabel}
          <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-1" />
        </span>
      </button>
    </article>
  );
}
