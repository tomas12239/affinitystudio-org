"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Download,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Upload,
} from "lucide-react";

type PixelSettings = {
  exposure: number;
  contrast: number;
  saturation: number;
  warmth: number;
  sharpness: number;
  vignette: number;
};

const DEFAULT_SETTINGS: PixelSettings = {
  exposure: 100,
  contrast: 100,
  saturation: 100,
  warmth: 0,
  sharpness: 0,
  vignette: 0,
};

const STUDIO_PRESETS: { label: string; values: PixelSettings }[] = [
  {
    label: "Neutral Raw",
    values: { ...DEFAULT_SETTINGS },
  },
  {
    label: "Obsidian Editorial",
    values: {
      exposure: 102,
      contrast: 118,
      saturation: 92,
      warmth: -6,
      sharpness: 18,
      vignette: 26,
    },
  },
  {
    label: "Warm Daylight",
    values: {
      exposure: 108,
      contrast: 106,
      saturation: 112,
      warmth: 18,
      sharpness: 10,
      vignette: 8,
    },
  },
  {
    label: "Monochrome Film",
    values: {
      exposure: 104,
      contrast: 124,
      saturation: 0,
      warmth: 0,
      sharpness: 22,
      vignette: 32,
    },
  },
];

const SAMPLE_FRAMES = [
  {
    label: "Studio Portrait",
    src: "/images/affinity-studio/studio-portrait.webp",
  },
  {
    label: "Espresso Product",
    src: "/images/affinity-studio/studio-product-cutout.webp",
  },
  {
    label: "Concrete Arch",
    src: "/images/affinity-studio/studio-architecture.webp",
  },
];

export default function PixelCanvasLab({
  onSendToAi,
}: {
  onSendToAi?: (prompt: string) => void;
}) {
  const [imageSrc, setImageSrc] = useState(SAMPLE_FRAMES[0].src);
  const [settings, setSettings] = useState<PixelSettings>(DEFAULT_SETTINGS);
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [imageDims, setImageDims] = useState<{ w: number; h: number } | null>(
    null,
  );
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !img.complete || img.naturalWidth === 0) return;

    const maxW = 1280;
    const scale = Math.min(1, maxW / img.naturalWidth);
    const w = Math.round(img.naturalWidth * scale);
    const h = Math.round(img.naturalHeight * scale);
    canvas.width = w;
    canvas.height = h;
    setImageDims({ w: img.naturalWidth, h: img.naturalHeight });

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);

    if (compareOriginal) {
      ctx.filter = "none";
      ctx.drawImage(img, 0, 0, w, h);
      return;
    }

    const sepiaAmt = settings.warmth > 0 ? settings.warmth * 0.6 : 0;
    const hueShift = settings.warmth < 0 ? settings.warmth * 0.7 : 0;
    const extraContrast = settings.contrast + settings.sharpness * 0.35;
    ctx.filter = `brightness(${settings.exposure}%) contrast(${extraContrast}%) saturate(${settings.saturation}%) sepia(${sepiaAmt}%) hue-rotate(${hueShift}deg)`;
    ctx.drawImage(img, 0, 0, w, h);
    ctx.filter = "none";

    if (settings.vignette > 0) {
      const grad = ctx.createRadialGradient(
        w / 2,
        h / 2,
        Math.min(w, h) * 0.25,
        w / 2,
        h / 2,
        Math.max(w, h) * 0.72,
      );
      grad.addColorStop(0, "rgba(0,0,0,0)");
      grad.addColorStop(1, `rgba(0,0,0,${(settings.vignette / 100) * 0.72})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
  }, [settings, compareOriginal]);

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      imgRef.current = img;
      drawCanvas();
    };
    img.src = imageSrc;
  }, [imageSrc, drawCanvas]);

  useEffect(() => {
    drawCanvas();
  }, [drawCanvas]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    setImageSrc(url);
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement("a");
    link.download = "affinitystudio-pixel-edit.png";
    link.href = canvas.toDataURL("image/png");
    link.click();
  };

  const sliders: {
    key: keyof PixelSettings;
    label: string;
    min: number;
    max: number;
    unit: string;
  }[] = [
    { key: "exposure", label: "Exposure", min: 50, max: 160, unit: "%" },
    { key: "contrast", label: "Contrast", min: 60, max: 160, unit: "%" },
    { key: "saturation", label: "Saturation", min: 0, max: 180, unit: "%" },
    { key: "warmth", label: "Color Temp", min: -40, max: 40, unit: "" },
    { key: "sharpness", label: "Micro-Contrast", min: 0, max: 50, unit: "" },
    { key: "vignette", label: "Vignette", min: 0, max: 80, unit: "%" },
  ];

  return (
    <div className="rounded-2xl border border-white/10 bg-[#121110] p-4 shadow-2xl sm:p-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Studio Control Rail */}
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#0b0a09] p-4 lg:col-span-4">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#00d4ff]">
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                <span>Pixel Lab · Local 0-Credit</span>
              </div>
              <button
                type="button"
                onClick={() => setSettings(DEFAULT_SETTINGS)}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-xs text-[#b7b2a9] hover:border-white/25 hover:text-white"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>

            {/* Presets */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {STUDIO_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setSettings(preset.values)}
                  className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-[#dfd9ce] transition hover:border-[#00d4ff]/50 hover:text-white"
                >
                  <span>{preset.label}</span>
                </button>
              ))}
            </div>

            {/* Sliders */}
            <div className="mt-4 space-y-3">
              {sliders.map((s) => (
                <label key={s.key} className="block">
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-[#d6d1c8]">
                      {s.label}
                    </span>
                    <span className="font-mono text-[#a7f175]">
                      {settings[s.key]}
                      {s.unit}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    value={settings[s.key]}
                    onChange={(e) =>
                      setSettings((prev) => ({
                        ...prev,
                        [s.key]: Number(e.target.value),
                      }))
                    }
                    className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/15 accent-[#a7f175]"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Actions */}
          <div className="space-y-2 border-t border-white/10 pt-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/[0.12]"
              >
                <Upload className="size-3.5" aria-hidden="true" />
                <span>Upload Photo</span>
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#a7f175] px-3 py-2 text-xs font-bold text-[#0c100b] transition hover:bg-[#baf690]"
              >
                <Download className="size-3.5" aria-hidden="true" />
                <span>Export PNG</span>
              </button>
            </div>
            {onSendToAi && (
              <button
                type="button"
                onClick={() =>
                  onSendToAi(
                    "Enhance studio lighting, recover shadow detail naturally, neutralize color cast, and preserve crisp editorial skin and surface texture",
                  )
                }
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#a7f175]/35 bg-[#a7f175]/10 px-3 py-2 text-xs font-semibold text-[#a7f175] transition hover:bg-[#a7f175]/20"
              >
                <Sparkles className="size-3.5" aria-hidden="true" />
                <span>Continue with AI Prompt Retouch</span>
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>
        </div>

        {/* Right Live Stage */}
        <div className="flex flex-col justify-between gap-3 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#a8a39b]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span>Sample frames:</span>
              {SAMPLE_FRAMES.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => setImageSrc(sample.src)}
                  className={`rounded-lg px-2.5 py-1 font-medium transition ${
                    imageSrc === sample.src
                      ? "bg-[#00d4ff]/20 text-[#00d4ff] border border-[#00d4ff]/40"
                      : "bg-white/[0.04] text-[#c8c3ba] border border-white/10 hover:text-white"
                  }`}
                >
                  <span>{sample.label}</span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onMouseDown={() => setCompareOriginal(true)}
              onMouseUp={() => setCompareOriginal(false)}
              onMouseLeave={() => setCompareOriginal(false)}
              onClick={() => setCompareOriginal((v) => !v)}
              className={`rounded-lg border px-2.5 py-1 font-medium transition ${
                compareOriginal
                  ? "border-[#a7f175] bg-[#a7f175]/15 text-[#a7f175]"
                  : "border-white/15 bg-white/[0.05] text-[#e5e0d8]"
              }`}
            >
              <span>{compareOriginal ? "Viewing Original" : "Compare Original"}</span>
            </button>
          </div>

          <div className="relative flex min-h-[280px] items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#070706] p-2 sm:min-h-[380px]">
            <canvas
              ref={canvasRef}
              className="max-h-[420px] w-auto max-w-full rounded-lg object-contain"
              aria-label="Live AffinityStudio Pixel Lab preview canvas"
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-[#8d887f]">
            <span>
              Runs locally in your browser via HTML5 Canvas — zero cloud upload
              needed for tone adjustments.
            </span>
            {imageDims && (
              <span className="font-mono text-[#b7b2a9]">
                {imageDims.w} × {imageDims.h} px
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
