"use client";

import { useState } from "react";
import { MoveHorizontal } from "lucide-react";

export default function ResultBeforeAfter({
  beforeSrc,
  afterSrc,
  beforeLabel,
  afterLabel,
  alt,
}: {
  beforeSrc: string;
  afterSrc: string;
  beforeLabel: string;
  afterLabel: string;
  alt: string;
}) {
  const [position, setPosition] = useState(50);

  return (
    <div className="relative mx-auto w-full overflow-hidden rounded-2xl border border-white/15 bg-black shadow-2xl">
      <div className="relative aspect-[4/3] w-full select-none overflow-hidden sm:aspect-[16/10]">
        <img
          src={afterSrc}
          alt={alt}
          className="h-full w-full object-contain"
        />
        <div
          className="pointer-events-none absolute inset-0 overflow-hidden"
          style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        >
          <img
            src={beforeSrc}
            alt={beforeLabel}
            className="h-full w-full object-contain"
          />
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-[#a7f175] shadow-[0_0_12px_rgba(167,241,117,0.85)]"
          style={{ left: `${position}%` }}
        >
          <div className="absolute left-1/2 top-1/2 grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-[#0b0e09] bg-[#a7f175] text-[#0b0e09] shadow-lg">
            <MoveHorizontal className="size-4" />
          </div>
        </div>
        <span className="pointer-events-none absolute left-3 top-3 z-10 rounded-full bg-black/75 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur">
          <span>{beforeLabel}</span>
        </span>
        <span className="pointer-events-none absolute right-3 top-3 z-10 rounded-full bg-[#a7f175] px-2.5 py-1 text-[11px] font-black text-[#0b0e09] shadow">
          <span>{afterLabel}</span>
        </span>
        <input
          type="range"
          min={2}
          max={98}
          value={position}
          aria-label={`${beforeLabel} / ${afterLabel}`}
          onChange={(e) => setPosition(Number(e.target.value))}
          className="absolute inset-0 z-20 h-full w-full cursor-ew-resize opacity-0"
        />
      </div>
    </div>
  );
}
