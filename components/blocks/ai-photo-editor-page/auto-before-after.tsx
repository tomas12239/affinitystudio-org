"use client";

import { cn } from "@/lib/utils";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";

export function AutoBeforeAfter({
  afterAlt,
  afterImage,
  afterLabel,
  beforeAlt,
  beforeImage,
  beforeLabel,
  className,
  comparisonLabel,
}: {
  afterAlt: string;
  afterImage: string;
  afterLabel: string;
  beforeAlt: string;
  beforeImage: string;
  beforeLabel: string;
  className?: string;
  comparisonLabel: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isInView, setIsInView] = useState(false);
  const [isInteracting, setIsInteracting] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [position, setPosition] = useState(50);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => {
      setPrefersReducedMotion(mediaQuery.matches);
      if (mediaQuery.matches) setPosition(50);
    };

    updateMotionPreference();
    mediaQuery.addEventListener("change", updateMotionPreference);
    return () => mediaQuery.removeEventListener("change", updateMotionPreference);
  }, []);

  useEffect(() => {
    const node = containerRef.current;
    if (!node || !("IntersectionObserver" in window)) {
      setIsInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => setIsInView(entry.isIntersecting),
      { rootMargin: "120px 0px", threshold: 0.15 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!isInView || isInteracting || prefersReducedMotion) return;

    let frame = 0;
    const startedAt = performance.now();
    const animate = (now: number) => {
      const phase = ((now - startedAt) / 5200) * Math.PI * 2;
      setPosition(50 + Math.sin(phase) * 28);
      frame = window.requestAnimationFrame(animate);
    };

    frame = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(frame);
  }, [isInView, isInteracting, prefersReducedMotion]);

  return (
    <div
      ref={containerRef}
      role="group"
      aria-label={comparisonLabel}
      className={cn(
        "group/comparison relative h-full w-full overflow-hidden rounded-3xl bg-[#dfeae5] shadow-sm focus-within:ring-2 focus-within:ring-[#0c8b68] focus-within:ring-offset-4",
        className,
      )}
      onPointerEnter={() => setIsInteracting(true)}
      onPointerLeave={() => setIsInteracting(false)}
    >
      <Image
        src={afterImage}
        alt={afterAlt}
        fill
        unoptimized
        sizes="(max-width: 1023px) 100vw, 58vw"
        className="object-cover"
      />

      <div
        className="absolute inset-0 overflow-hidden"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
      >
        <Image
          src={beforeImage}
          alt={beforeAlt}
          fill
          unoptimized
          sizes="(max-width: 1023px) 100vw, 58vw"
          className="object-cover"
        />
      </div>

      <span className="pointer-events-none absolute left-4 top-4 z-20 rounded-full bg-[#102e27]/88 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-white shadow-sm backdrop-blur-sm">
        {beforeLabel}
      </span>
      <span className="pointer-events-none absolute right-4 top-4 z-20 rounded-full bg-white/92 px-3 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#0b6d52] shadow-sm backdrop-blur-sm">
        {afterLabel}
      </span>

      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 z-20 w-px bg-white shadow-[0_0_0_1px_rgba(16,46,39,0.14),0_0_18px_rgba(16,46,39,0.22)]"
        style={{ left: `${position}%` }}
      >
        <span className="absolute left-1/2 top-1/2 flex size-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#c9ddd4] bg-white text-[#0b6d52] shadow-lg transition-transform group-hover/comparison:scale-105">
          <span className="flex gap-1">
            <span className="h-4 w-0.5 rounded-full bg-current" />
            <span className="h-4 w-0.5 rounded-full bg-current" />
          </span>
        </span>
      </div>

      <input
        type="range"
        min="0"
        max="100"
        value={Math.round(position)}
        onChange={(event) => setPosition(Number(event.target.value))}
        onFocus={() => setIsInteracting(true)}
        onBlur={() => setIsInteracting(false)}
        aria-label={comparisonLabel}
        aria-valuetext={`${Math.round(position)}% ${beforeLabel}`}
        className="absolute inset-0 z-30 h-full w-full cursor-ew-resize opacity-0"
      />
    </div>
  );
}
