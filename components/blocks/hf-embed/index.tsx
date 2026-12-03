"use client";

import { useEffect, useMemo, useRef, useState } from "react";

interface HFEmbedProps {
  backups: string[]; // ordered fallback list
  height?: number | string;
  className?: string;
  switchTimeoutMs?: number; // fallback to next URL if not loaded in time
}

export default function HFEmbed({
  backups,
  height = 820,
  className,
  switchTimeoutMs = 15000,
}: HFEmbedProps) {
  const validBackups = useMemo(() => backups.filter(Boolean), [backups]);
  const [index, setIndex] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const timerRef = useRef<number | null>(null);

  const currentUrl = validBackups[Math.min(index, validBackups.length - 1)] || "";

  useEffect(() => {
    setLoaded(false);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      if (!loaded) {
        setIndex((i) => Math.min(i + 1, validBackups.length - 1));
      }
    }, switchTimeoutMs);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUrl]);

  const handleLoad = () => {
    setLoaded(true);
    if (timerRef.current) window.clearTimeout(timerRef.current);
  };

  const handleError = () => {
    setIndex((i) => Math.min(i + 1, validBackups.length - 1));
  };

  return (
    <section className={className || "py-12 md:py-20"}>
      <div className="container mx-auto px-6">
        <div className="relative w-full overflow-hidden rounded-2xl border bg-white/70 shadow-xl">
          <iframe
            key={currentUrl}
            src={currentUrl}
            title="Embedded Space"
            className="w-full"
            style={{ height: typeof height === "number" ? `${height}px` : height, minHeight: "600px" }}
            loading="eager"
            allow="microphone; camera; clipboard-write; accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
            frameBorder={0}
            onLoad={handleLoad}
            onError={handleError}
          />
        </div>
      </div>
    </section>
  );
}
