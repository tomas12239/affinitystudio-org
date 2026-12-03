"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";

export function VideoCarousel({ videos }: { videos: string[] }) {
  const commonT = useTranslations("common");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isInViewport, setIsInViewport] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRefs = useRef<Array<HTMLVideoElement | null>>([]);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (!("IntersectionObserver" in window)) {
      setIsInViewport(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsInViewport(entry.isIntersecting);
      },
      { rootMargin: "160px 0px" }
    );
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isInViewport || videos.length <= 1) return;

    intervalRef.current = setInterval(() => {
      setCurrentIndex((index) => (index + 1) % videos.length);
    }, 8000);

    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isInViewport, videos.length]);

  useEffect(() => {
    videoRefs.current.forEach((video, index) => {
      if (!video) return;
      if (isInViewport && index === currentIndex) {
        void video.play().catch(() => undefined);
      } else {
        video.pause();
        if (video.currentTime) video.currentTime = 0;
      }
    });
  }, [currentIndex, isInViewport]);

  if (!videos.length) return null;

  const select = (index: number) => {
    setCurrentIndex(index);
  };

  return (
    <div ref={containerRef} className="group relative w-full overflow-hidden rounded-xl bg-slate-950">
      <div className="relative aspect-video w-full">
        {videos.map((url, index) => (
          <video
            key={url}
            ref={(element) => { videoRefs.current[index] = element; }}
            src={isInViewport && index === currentIndex ? url : undefined}
            muted
            playsInline
            autoPlay={isInViewport && index === currentIndex}
            preload={isInViewport && index === currentIndex ? "metadata" : "none"}
            controls={index === currentIndex}
            onEnded={() => select((index + 1) % videos.length)}
            onLoadedData={() => isInViewport && index === currentIndex && void videoRefs.current[index]?.play().catch(() => undefined)}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${index === currentIndex ? "z-10 opacity-100" : "pointer-events-none opacity-0"}`}
          />
        ))}
      </div>
      {videos.length > 1 && (
        <>
          <button type="button" aria-label={commonT("previous")} onClick={() => select((currentIndex - 1 + videos.length) % videos.length)} className="absolute left-2 top-1/2 z-20 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-slate-950/65 text-white backdrop-blur transition hover:bg-slate-950/85"><ChevronLeft className="h-5 w-5" /></button>
          <button type="button" aria-label={commonT("next")} onClick={() => select((currentIndex + 1) % videos.length)} className="absolute right-2 top-1/2 z-20 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-slate-950/65 text-white backdrop-blur transition hover:bg-slate-950/85"><ChevronRight className="h-5 w-5" /></button>
          <div className="absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 gap-1.5 rounded-full bg-slate-950/45 px-2.5 py-2 backdrop-blur">
            {videos.map((_, index) => <button key={index} type="button" aria-label={`${commonT("view")} ${index + 1}`} onClick={() => select(index)} className="grid h-7 min-w-7 place-items-center rounded-full"><span className={`block h-1.5 rounded-full transition-all ${index === currentIndex ? "w-7 bg-white" : "w-1.5 bg-white/50 hover:bg-white/80"}`} /></button>)}
          </div>
        </>
      )}
    </div>
  );
}
