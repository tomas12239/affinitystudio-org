"use client";

import { ImageIcon, WandSparkles } from "lucide-react";
import { useState } from "react";

import {
  Carousel,
  CarouselContent,
  CarouselItem,
  CarouselNext,
  CarouselPrevious,
} from "@/components/ui/carousel";
import { trackAnalyticsEvent } from "@/lib/analytics";

export type ImageCreationItem = {
  image: string;
  label: string;
  title: string;
  description: string;
  alt: string;
};

export default function ImageCreationCarousel({
  editorItems,
  generatorItems,
}: {
  editorItems: ImageCreationItem[];
  generatorItems: ImageCreationItem[];
}) {
  const [activeTab, setActiveTab] = useState<"editor" | "generator">("editor");
  const items = activeTab === "editor" ? editorItems : generatorItems;

  const selectTab = (tab: "editor" | "generator") => {
    setActiveTab(tab);
    trackAnalyticsEvent("homepage_control_clicked", {
      action: "image_showcase_tab",
      source: tab,
    });
  };

  return (
    <div className="relative mt-5 md:mt-6">
      <div
        aria-label="Choose an image showcase"
        className="mb-4 inline-flex rounded-2xl border border-white/10 bg-white/[0.035] p-1"
        role="tablist"
      >
        <button
          aria-selected={activeTab === "editor"}
          className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-black transition sm:px-5 ${
            activeTab === "editor"
              ? "bg-emerald-300 text-emerald-950"
              : "text-slate-400 hover:bg-white/[0.055] hover:text-white"
          }`}
          onClick={() => selectTab("editor")}
          role="tab"
          type="button"
        >
          <WandSparkles aria-hidden="true" className="size-4" />
          <span>AI Photo Editor</span>
        </button>
        <button
          aria-selected={activeTab === "generator"}
          className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-black transition sm:px-5 ${
            activeTab === "generator"
              ? "bg-emerald-300 text-emerald-950"
              : "text-slate-400 hover:bg-white/[0.055] hover:text-white"
          }`}
          onClick={() => selectTab("generator")}
          role="tab"
          type="button"
        >
          <ImageIcon aria-hidden="true" className="size-4" />
          <span>AI Image Generator</span>
        </button>
      </div>

      <Carousel
        aria-label="AffinityStudio image creations"
        className="group/carousel relative"
        key={activeTab}
        opts={{ align: "start", dragFree: true, loop: items.length > 1 }}
      >
        <CarouselContent className="-ml-3 md:-ml-4">
          {items.map((item) => (
            <CarouselItem
              className="basis-[86%] pl-3 sm:basis-[58%] md:basis-[42%] md:pl-4 xl:basis-1/5"
              key={`${activeTab}-${item.title}`}
            >
              <article className="group/card h-full select-none overflow-hidden rounded-[1.35rem] border border-white/10 bg-[#0d120f] shadow-[0_24px_70px_rgba(0,0,0,0.3)] transition duration-300 hover:-translate-y-1 hover:border-emerald-300/25">
                <a
                  aria-label={`${item.title}. Try it in AffinityStudio`}
                  className="block h-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
                  href="#upload-section"
                  onClick={() =>
                    trackAnalyticsEvent("homepage_control_clicked", {
                      action: "image_showcase_creation",
                      source: item.title,
                    })
                  }
                >
                  <div className="relative aspect-[16/9] overflow-hidden bg-[#080b09]">
                    <img
                      alt={item.alt}
                      className="h-full w-full object-cover transition duration-700 group-hover/card:scale-[1.025]"
                      decoding="async"
                      height={540}
                      loading="lazy"
                      src={item.image}
                      width={960}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/10" />
                    <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[0.6rem] font-black uppercase tracking-[0.14em] text-emerald-200 backdrop-blur-md">
                      <span className="size-1.5 rounded-full bg-[#baff58] shadow-[0_0_12px_#baff58]" />
                      {item.label}
                    </span>
                    <span className="absolute bottom-3 right-3 grid size-9 place-items-center rounded-full border border-white/15 bg-white/10 text-white backdrop-blur-md transition group-hover/card:scale-110 group-hover/card:bg-[#baff58] group-hover/card:text-[#071008]">
                      <ImageIcon aria-hidden="true" className="size-3.5" />
                    </span>
                  </div>
                  <div className="min-h-[5.75rem] p-3.5">
                    <h3 className="text-base font-black tracking-[-0.025em] text-white">
                      {item.title}
                    </h3>
                    <p className="mt-1 line-clamp-1 text-xs leading-5 text-slate-400">
                      {item.description}
                    </p>
                  </div>
                </a>
              </article>
            </CarouselItem>
          ))}
        </CarouselContent>
        <CarouselPrevious className="left-3 z-30 hidden size-10 border-white/10 bg-black/70 text-white hover:bg-[#baff58] hover:text-[#071008] sm:flex" />
        <CarouselNext className="right-3 z-30 hidden size-10 border-white/10 bg-black/70 text-white hover:bg-[#baff58] hover:text-[#071008] sm:flex" />
      </Carousel>
    </div>
  );
}
