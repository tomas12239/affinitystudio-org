"use client";

import {
  type ComponentPropsWithoutRef,
  useEffect,
  useRef,
} from "react";

type AutoplayVideoProps = Omit<
  ComponentPropsWithoutRef<"video">,
  "autoPlay" | "loop" | "muted" | "playsInline"
>;

export default function AutoplayVideo({
  preload = "none",
  ...props
}: AutoplayVideoProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // Setting both properties keeps autoplay reliable in Safari as well as
    // Chromium-based mobile browsers.
    video.muted = true;
    video.defaultMuted = true;

    let mediaActivated = false;
    const play = () => {
      if (!mediaActivated) {
        mediaActivated = true;
        video.preload = "metadata";
        video.load();
      }
      void video.play().catch(() => undefined);
    };

    if (!("IntersectionObserver" in window)) {
      play();
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          play();
        } else {
          video.pause();
        }
      },
      {
        rootMargin: "200px 0px",
        threshold: 0.01,
      },
    );

    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  return (
    <video
      ref={videoRef}
      loop
      muted
      playsInline
      preload={preload}
      {...props}
    />
  );
}
