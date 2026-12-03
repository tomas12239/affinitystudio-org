import { getTranslations } from "next-intl/server";
import { SHOWCASE_VIDEOS } from "@/lib/showcase-video-library";
import VideoShowcaseCard from "./video-showcase-card";

export default async function VideoShowcaseGallery() {
  const t = await getTranslations("video_showcase");

  return (
    <section
      id="video-showcase-gallery"
      aria-labelledby="video-showcase-gallery-title"
      className="relative overflow-hidden bg-black py-14 text-white sm:py-16 lg:py-20"
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-300/35 to-transparent"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute left-1/2 top-24 h-80 w-[60rem] -translate-x-1/2 rounded-full bg-emerald-500/[0.05] blur-[120px]"
        aria-hidden="true"
      />

      <div className="landing-wide-shell relative z-10">
        <header className="mx-auto mb-9 max-w-6xl text-center sm:mb-12">
          <h2
            id="video-showcase-gallery-title"
            className="text-balance text-3xl font-black leading-[1.02] tracking-[-0.04em] sm:text-4xl lg:whitespace-nowrap lg:text-5xl"
          >
            {t("title")}
          </h2>
          <p className="mx-auto mt-4 max-w-3xl text-sm leading-6 text-slate-400 sm:mt-5 sm:text-lg sm:leading-8">
            {t("description")}
          </p>
        </header>

        <div className="columns-1 gap-3 min-[480px]:columns-2 sm:gap-4 lg:columns-3 xl:columns-4">
          {SHOWCASE_VIDEOS.map((video) => (
            <VideoShowcaseCard key={video.id} video={video} />
          ))}
        </div>
      </div>
    </section>
  );
}
