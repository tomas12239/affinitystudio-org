"use client";

import { ArrowUpRight, MousePointer2, Sparkles } from "lucide-react";
import { useScrollAnimation } from "@/components/hooks/useScrollAnimation";
import { useTranslations } from "next-intl";

interface TransformationItem {
  style: string;
  title: string;
  description: string;
  image: string;
  bgGradient: string;
}

export default function Transformations() {
  const { ref, isVisible } = useScrollAnimation();
  const t = useTranslations("transformations");
  const caseImages = [
    "/imgs/case/下载 (11).png",
    "/imgs/case/下载 (12).png",
    "/imgs/case/下载 (13).png",
  ];
  const bgGradients = [
    "from-rose-950/20 via-[#0b100e] to-rose-950/10",
    "from-emerald-950/40 via-[#0b100e] to-emerald-950/20",
    "from-slate-950 via-[#0b100e] to-slate-900/70",
  ];
  const transformations: TransformationItem[] = t.raw("examples").map((example: any, index: number) => ({
    ...example,
    image: caseImages[index] || caseImages[0],
    bgGradient: bgGradients[index] || bgGradients[0],
  }));

  const imagesLd = {
    "@context": "https://schema.org",
    "@graph": transformations.map((item) => ({
      "@type": "ImageObject",
      contentUrl: item.image,
      description: item.title,
    })),
  };

  const videoLd = {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: "AffinityStudio Image Generation Demo",
    description: "Watch how AffinityStudio transforms text prompts into stunning images",
    thumbnailUrl: transformations[0]?.image || caseImages[0],
    uploadDate: new Date().toISOString(),
    duration: "PT2M",
    contentUrl: "https://www.affinitystudio.org/demo-video.mp4",
    embedUrl: "https://www.affinitystudio.org/demo-video.mp4",
    publisher: {
      "@type": "Organization",
      name: "AffinityStudio",
      logo: {
        "@type": "ImageObject",
        url: "https://www.affinitystudio.org/logo.svg",
      },
    },
  };

  return (
    <section
      id="feature"
      ref={ref}
      className={`bg-black py-14 text-white transition-all duration-1000 md:py-28 ${
        isVisible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-20"
      }`}
    >
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(imagesLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(videoLd) }}
      />

      <div className="landing-wide-shell">
        <div className="mb-12 border-b border-white/10 pb-8 md:mb-16 md:pb-10">
          <p className="mb-4 inline-flex items-center gap-2 text-sm font-bold text-emerald-400">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-400/15">
              <Sparkles className="h-3 w-3" />
            </span>
            {t("badge")}
          </p>
          <div className="grid gap-5 md:grid-cols-[1.1fr_1fr] md:items-end">
            <h2 className="text-balance text-4xl font-black leading-[0.95] tracking-[-0.03em] text-white md:text-6xl">
              {t("title")}
            </h2>
            <div className="max-w-xl self-end justify-self-start md:justify-self-end">
              <p className="text-lg leading-8 text-slate-400">{t("description")}</p>
              <div className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-slate-500">
                <MousePointer2 className="h-4 w-4" />
                {t("cta_description")}
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-6 md:gap-8 lg:gap-12">
          {transformations.map((transformation, index) => {
            const isEven = index % 2 === 0;
            return (
              <div
                key={index}
                className="group relative w-full overflow-hidden rounded-[1.75rem] transition-all duration-300 md:rounded-[2rem]"
              >
                <div
                  className={`absolute inset-0 rounded-[1.75rem] border border-white/10 bg-gradient-to-br md:rounded-[2rem] ${transformation.bgGradient}`}
                />

                <div className="relative z-10 flex flex-col md:flex-row md:items-stretch">
                  <div className={`shrink-0 p-3 md:w-[55%] md:p-4 ${isEven ? "" : "md:order-2"}`}>
                    <div className="relative overflow-hidden rounded-xl bg-slate-950 shadow-lg shadow-slate-950/10 md:rounded-2xl">
                      {index === 0 && (
                        <div className="absolute left-3 top-3 z-20 rounded-full border border-white/20 bg-white/95 px-3 py-1 text-xs font-bold text-slate-800 shadow-sm backdrop-blur">
                          Featured
                        </div>
                      )}
                      <img
                        src={transformation.image}
                        alt={`${transformation.title} - ${transformation.style} style | AffinityStudio transformation`}
                        className="h-full max-h-[520px] w-full object-cover transition-transform duration-700 group-hover:scale-105"
                        loading="lazy"
                      />
                    </div>
                  </div>

                  <div className={`flex flex-col justify-center p-5 md:w-[45%] md:p-8 lg:p-12 ${isEven ? "" : "md:order-1"}`}>
                    <p className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-[0.18em] text-emerald-400">
                      <span className="h-3 w-3 rounded-full bg-emerald-400/20" />
                      {transformation.style}
                    </p>
                    <h3 className="mt-3 text-2xl font-black leading-[0.96] tracking-[-0.02em] text-white md:text-3xl lg:text-4xl">
                      {transformation.title}
                    </h3>
                    <p className="mt-3 text-sm leading-6 text-slate-400 md:mt-4 md:text-base md:leading-7">
                      {transformation.description}
                    </p>

                    <div className="mt-5 flex flex-wrap gap-2 md:mt-6">
                      {t.raw("features").map((feature: string, featureIndex: number) => (
                        <span
                          key={featureIndex}
                          className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-semibold text-slate-300 shadow-sm transition hover:border-emerald-400/30 hover:bg-emerald-400/10 hover:text-emerald-300"
                        >
                          {feature}
                        </span>
                      ))}
                    </div>

                    <div className="mt-6 flex items-center gap-2 text-xs font-semibold text-slate-400 transition group-hover:text-emerald-600 md:mt-8">
                      <span>{t("cta_title")}</span>
                      <ArrowUpRight className="h-3.5 w-3.5 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
