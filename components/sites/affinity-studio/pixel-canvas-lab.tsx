"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Crop,
  Download,
  FlipHorizontal2,
  FlipVertical2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  SplitSquareHorizontal,
  Upload,
} from "lucide-react";
import { trackAnalyticsEvent } from "@/lib/analytics";
import { useAppContext } from "@/contexts/app";

type PixelSettings = {
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  clarity: number;
  saturation: number;
  warmth: number;
  tint: number;
  vignette: number;
  grain: number;
};

type CropRatio = "original" | "1:1" | "4:5" | "3:2" | "16:9";
type ExportFormat = "png" | "jpg" | "webp";

type TransformState = {
  rotation: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  cropRatio: CropRatio;
};

const DEFAULT_SETTINGS: PixelSettings = {
  exposure: 100,
  contrast: 100,
  highlights: 0,
  shadows: 0,
  clarity: 0,
  saturation: 100,
  warmth: 0,
  tint: 0,
  vignette: 0,
  grain: 0,
};

const DEFAULT_TRANSFORM: TransformState = {
  rotation: 0,
  flipH: false,
  flipV: false,
  cropRatio: "original",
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
      highlights: -14,
      shadows: 12,
      clarity: 18,
      saturation: 90,
      warmth: -6,
      tint: 2,
      vignette: 26,
      grain: 8,
    },
  },
  {
    label: "Warm Daylight",
    values: {
      exposure: 108,
      contrast: 106,
      highlights: -8,
      shadows: 18,
      clarity: 10,
      saturation: 112,
      warmth: 18,
      tint: 4,
      vignette: 8,
      grain: 0,
    },
  },
  {
    label: "Monochrome Film",
    values: {
      exposure: 104,
      contrast: 126,
      highlights: -10,
      shadows: 14,
      clarity: 24,
      saturation: 0,
      warmth: 0,
      tint: 0,
      vignette: 32,
      grain: 18,
    },
  },
  {
    label: "Cool Architectural",
    values: {
      exposure: 101,
      contrast: 114,
      highlights: -18,
      shadows: 20,
      clarity: 22,
      saturation: 94,
      warmth: -16,
      tint: -4,
      vignette: 14,
      grain: 0,
    },
  },
  {
    label: "Soft Portrait",
    values: {
      exposure: 106,
      contrast: 98,
      highlights: -12,
      shadows: 22,
      clarity: 4,
      saturation: 104,
      warmth: 10,
      tint: 6,
      vignette: 12,
      grain: 6,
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

const CROP_RATIOS: { id: CropRatio; label: string; ratio: number | null }[] = [
  { id: "original", label: "Original", ratio: null },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:5", label: "4:5", ratio: 4 / 5 },
  { id: "3:2", label: "3:2", ratio: 3 / 2 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
];

function clamp255(v: number) {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}

function renderTransformedSource(
  img: HTMLImageElement,
  transform: TransformState,
  maxEdge: number,
): HTMLCanvasElement {
  const rotated = transform.rotation === 90 || transform.rotation === 270;
  const rawW = rotated ? img.naturalHeight : img.naturalWidth;
  const rawH = rotated ? img.naturalWidth : img.naturalHeight;

  // Step 1: render rotated + flipped frame
  const baseScale = Math.min(1, maxEdge / Math.max(rawW, rawH));
  const bw = Math.max(1, Math.round(rawW * baseScale));
  const bh = Math.max(1, Math.round(rawH * baseScale));

  const temp = document.createElement("canvas");
  temp.width = bw;
  temp.height = bh;
  const tctx = temp.getContext("2d");
  if (!tctx) return temp;

  tctx.save();
  tctx.translate(bw / 2, bh / 2);
  tctx.rotate((transform.rotation * Math.PI) / 180);
  tctx.scale(transform.flipH ? -1 : 1, transform.flipV ? -1 : 1);
  const drawW = rotated ? bh : bw;
  const drawH = rotated ? bw : bh;
  tctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  tctx.restore();

  // Step 2: center-crop to selected aspect ratio if requested
  const ratioDef = CROP_RATIOS.find((item) => item.id === transform.cropRatio);
  if (!ratioDef || ratioDef.ratio == null) {
    return temp;
  }

  const targetRatio = ratioDef.ratio;
  const currentRatio = bw / bh;
  let sx = 0;
  let sy = 0;
  let sw = bw;
  let sh = bh;
  if (currentRatio > targetRatio) {
    sw = Math.max(1, Math.round(bh * targetRatio));
    sx = Math.round((bw - sw) / 2);
  } else if (currentRatio < targetRatio) {
    sh = Math.max(1, Math.round(bw / targetRatio));
    sy = Math.round((bh - sh) / 2);
  }

  const cropped = document.createElement("canvas");
  cropped.width = sw;
  cropped.height = sh;
  const cctx = cropped.getContext("2d");
  if (cctx) {
    cctx.drawImage(temp, sx, sy, sw, sh, 0, 0, sw, sh);
  }
  return cropped;
}

function renderGradedCanvas(
  source: HTMLCanvasElement,
  settings: PixelSettings,
): HTMLCanvasElement {
  const w = source.width;
  const h = source.height;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d", { willReadFrequently: true });
  if (!ctx) return out;

  const sepiaAmt = settings.warmth > 0 ? settings.warmth * 0.45 : 0;
  const hueShift = settings.warmth < 0 ? settings.warmth * 0.55 : 0;
  const extraContrast = settings.contrast + settings.clarity * 0.42;
  ctx.filter = `brightness(${settings.exposure}%) contrast(${extraContrast}%) saturate(${settings.saturation}%) sepia(${sepiaAmt}%) hue-rotate(${hueShift}deg)`;
  ctx.drawImage(source, 0, 0, w, h);
  ctx.filter = "none";

  // Pixel-level tonal curve (Highlights / Shadows / Tint / Film Grain)
  const needsPixelPass =
    settings.highlights !== 0 ||
    settings.shadows !== 0 ||
    settings.tint !== 0 ||
    settings.grain > 0;

  if (needsPixelPass) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const data = imgData.data;
    const hiFactor = settings.highlights * 0.85;
    const shFactor = settings.shadows * 0.9;
    const tintG = settings.tint * 0.65;
    const tintRB = -settings.tint * 0.35;
    const grainAmp = settings.grain * 0.7;

    for (let i = 0; i < data.length; i += 4) {
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];

      const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      // Smooth highlight weight (upper tones) & shadow weight (lower tones)
      const hiWeight = lum > 0.5 ? (lum - 0.5) * 2 : 0;
      const shWeight = lum < 0.5 ? (0.5 - lum) * 2 : 0;
      const delta = hiWeight * hiWeight * hiFactor + shWeight * shWeight * shFactor;

      let noise = 0;
      if (grainAmp > 0) {
        // Fast deterministic pseudo-random film grain per pixel
        const seed = Math.sin(i * 12.9898) * 43758.5453;
        noise = ((seed - Math.floor(seed)) - 0.5) * 2 * grainAmp;
      }

      r = clamp255(r + delta + tintRB + noise);
      g = clamp255(g + delta + tintG + noise);
      b = clamp255(b + delta + tintRB + noise);

      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
    }
    ctx.putImageData(imgData, 0, 0);
  }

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

  return out;
}

function drawRgbHistogram(
  source: HTMLCanvasElement,
  histCanvas: HTMLCanvasElement | null,
) {
  if (!histCanvas) return;
  const hctx = histCanvas.getContext("2d");
  const sctx = source.getContext("2d", { willReadFrequently: true });
  if (!hctx || !sctx) return;

  const w = source.width;
  const h = source.height;
  if (w === 0 || h === 0) return;

  const data = sctx.getImageData(0, 0, w, h).data;
  const bins = 64;
  const rBins = new Uint32Array(bins);
  const gBins = new Uint32Array(bins);
  const bBins = new Uint32Array(bins);
  const lBins = new Uint32Array(bins);

  // Stride pixels for snappy real-time update
  const stride = Math.max(1, Math.floor((w * h) / 24000)) * 4;
  for (let i = 0; i < data.length; i += stride) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    rBins[r >> 2]++;
    gBins[g >> 2]++;
    bBins[b >> 2]++;
    lBins[lum >> 2]++;
  }

  let peak = 1;
  for (let i = 1; i < bins - 1; i++) {
    peak = Math.max(peak, rBins[i], gBins[i], bBins[i], lBins[i]);
  }

  const cw = histCanvas.width;
  const ch = histCanvas.height;
  hctx.clearRect(0, 0, cw, ch);

  // Subtle darkroom gridlines
  hctx.strokeStyle = "rgba(255,255,255,0.06)";
  hctx.lineWidth = 1;
  for (let gx = 1; gx <= 3; gx++) {
    const x = (cw / 4) * gx;
    hctx.beginPath();
    hctx.moveTo(x, 0);
    hctx.lineTo(x, ch);
    hctx.stroke();
  }

  const plot = (arr: Uint32Array, fill: string, stroke: string) => {
    hctx.beginPath();
    hctx.moveTo(0, ch);
    for (let i = 0; i < bins; i++) {
      const x = (i / (bins - 1)) * cw;
      const norm = Math.min(1, arr[i] / peak);
      const y = ch - norm * (ch - 4);
      hctx.lineTo(x, y);
    }
    hctx.lineTo(cw, ch);
    hctx.closePath();
    hctx.fillStyle = fill;
    hctx.fill();
    hctx.strokeStyle = stroke;
    hctx.lineWidth = 1;
    hctx.stroke();
  };

  plot(rBins, "rgba(248, 113, 113, 0.16)", "rgba(248, 113, 113, 0.55)");
  plot(gBins, "rgba(167, 241, 117, 0.16)", "rgba(167, 241, 117, 0.65)");
  plot(bBins, "rgba(56, 189, 248, 0.16)", "rgba(56, 189, 248, 0.55)");
  plot(lBins, "rgba(255, 255, 255, 0.10)", "rgba(245, 242, 235, 0.72)");
}

export default function PixelCanvasLab({
  onSendToAi,
  externalImageSrc,
}: {
  onSendToAi?: (prompt: string, file?: File) => void;
  externalImageSrc?: string | null;
}) {
  const t = useTranslations("pixelLab");
  const { user, setShowPricingModal } = useAppContext();
  const isPaidUser = Boolean(user?.credits?.is_recharged);
  const resolvedExternalSrc = externalImageSrc
    ? (externalImageSrc.startsWith("/") && !externalImageSrc.startsWith("//")) ||
      externalImageSrc.startsWith("data:image/") ||
      externalImageSrc.startsWith("blob:")
      ? externalImageSrc
      : `/api/image-preview?url=${encodeURIComponent(externalImageSrc)}`
    : null;
  const [imageSrc, setImageSrc] = useState(
    resolvedExternalSrc || SAMPLE_FRAMES[0].src,
  );
  const ownedBlobUrlRef = useRef<string | null>(null);
  const [isSendingToAi, setIsSendingToAi] = useState(false);
  const sendingToAiRef = useRef(false);

  const replaceImageSrc = useCallback((nextSrc: string, isOwnedBlob = false) => {
    if (ownedBlobUrlRef.current && ownedBlobUrlRef.current !== nextSrc) {
      URL.revokeObjectURL(ownedBlobUrlRef.current);
      ownedBlobUrlRef.current = null;
    }
    if (isOwnedBlob) {
      ownedBlobUrlRef.current = nextSrc;
    }
    setImageSrc(nextSrc);
  }, []);

  useEffect(() => {
    return () => {
      if (ownedBlobUrlRef.current) {
        URL.revokeObjectURL(ownedBlobUrlRef.current);
        ownedBlobUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (resolvedExternalSrc) {
      replaceImageSrc(resolvedExternalSrc, false);
      setTransform(DEFAULT_TRANSFORM);
    }
  }, [resolvedExternalSrc, replaceImageSrc]);
  const [settings, setSettings] = useState<PixelSettings>(DEFAULT_SETTINGS);
  const [transform, setTransform] = useState<TransformState>(DEFAULT_TRANSFORM);
  const [activePreset, setActivePreset] = useState<string>("Neutral Raw");
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [splitEnabled, setSplitEnabled] = useState(true);
  const [splitPercent, setSplitPercent] = useState(50);
  const [exportFormat, setExportFormat] = useState<ExportFormat>("png");
  const [exportQuality, setExportQuality] = useState(92);
  const [imageDims, setImageDims] = useState<{ w: number; h: number } | null>(
    null,
  );

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const histCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingSplitRef = useRef(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img || !img.complete || img.naturalWidth === 0) return;

    const originalLayer = renderTransformedSource(img, transform, 1280);
    const gradedLayer = renderGradedCanvas(originalLayer, settings);

    const w = originalLayer.width;
    const h = originalLayer.height;
    canvas.width = w;
    canvas.height = h;
    setImageDims({ w, h });

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, w, h);

    if (compareOriginal) {
      ctx.drawImage(originalLayer, 0, 0, w, h);
      drawRgbHistogram(originalLayer, histCanvasRef.current);
      return;
    }

    if (splitEnabled) {
      const splitX = Math.round((w * splitPercent) / 100);
      // Left: Original
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, h);
      ctx.clip();
      ctx.drawImage(originalLayer, 0, 0, w, h);
      ctx.restore();

      // Right: Graded
      ctx.save();
      ctx.beginPath();
      ctx.rect(splitX, 0, w - splitX, h);
      ctx.clip();
      ctx.drawImage(gradedLayer, 0, 0, w, h);
      ctx.restore();
    } else {
      ctx.drawImage(gradedLayer, 0, 0, w, h);
    }

    drawRgbHistogram(gradedLayer, histCanvasRef.current);
  }, [settings, transform, compareOriginal, splitEnabled, splitPercent]);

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
    replaceImageSrc(url, true);
    setTransform(DEFAULT_TRANSFORM);
  };

  const handleResetAll = () => {
    setSettings(DEFAULT_SETTINGS);
    setTransform(DEFAULT_TRANSFORM);
    setActivePreset("Neutral Raw");
    setCompareOriginal(false);
  };

  const handlePresetClick = (preset: { label: string; values: PixelSettings }) => {
    setSettings(preset.values);
    setActivePreset(preset.label);
    trackAnalyticsEvent("pixel_lab_preset_applied", {
      preset: preset.label,
    });
  };

  const updateSplitFromPointer = (clientX: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPercent(Math.max(4, Math.min(96, Math.round(pct))));
  };

  const handleDownload = () => {
    const img = imgRef.current;
    if (!img || !img.complete || img.naturalWidth === 0) return;

    // Export at full native resolution (up to 4096px edge) without split curtain line
    const fullSource = renderTransformedSource(img, transform, 4096);
    const fullGraded = renderGradedCanvas(fullSource, settings);

    const mime =
      exportFormat === "jpg"
        ? "image/jpeg"
        : exportFormat === "webp"
          ? "image/webp"
          : "image/png";
    const quality = exportFormat === "png" ? undefined : exportQuality / 100;
    const link = document.createElement("a");
    link.download = `affinitystudio-darkroom.${exportFormat}`;
    link.href = fullGraded.toDataURL(mime, quality);
    link.click();

    trackAnalyticsEvent("pixel_lab_export", {
      format: exportFormat,
      quality: exportFormat === "png" ? 100 : exportQuality,
      crop_ratio: transform.cropRatio,
      preset: activePreset,
      rotation: transform.rotation,
    });
  };

  const presetLabelMap: Record<string, string> = {
    "Neutral Raw": t("presets.neutralRaw"),
    "Obsidian Editorial": t("presets.obsidianEditorial"),
    "Warm Daylight": t("presets.warmDaylight"),
    "Monochrome Film": t("presets.monochromeFilm"),
    "Cool Architectural": t("presets.coolArchitectural"),
    "Soft Portrait": t("presets.softPortrait"),
  };

  const sampleLabelMap: Record<string, string> = {
    "Studio Portrait": t("samples.portrait"),
    "Espresso Product": t("samples.product"),
    "Concrete Arch": t("samples.architecture"),
  };

  const sliders: {
    key: keyof PixelSettings;
    label: string;
    min: number;
    max: number;
    unit: string;
  }[] = [
    { key: "exposure", label: t("sliders.exposure"), min: 50, max: 160, unit: "%" },
    { key: "contrast", label: t("sliders.contrast"), min: 60, max: 160, unit: "%" },
    { key: "highlights", label: t("sliders.highlights"), min: -50, max: 50, unit: "" },
    { key: "shadows", label: t("sliders.shadows"), min: -50, max: 50, unit: "" },
    { key: "clarity", label: t("sliders.clarity"), min: 0, max: 50, unit: "" },
    { key: "saturation", label: t("sliders.saturation"), min: 0, max: 180, unit: "%" },
    { key: "warmth", label: t("sliders.warmth"), min: -40, max: 40, unit: "" },
    { key: "tint", label: t("sliders.tint"), min: -30, max: 30, unit: "" },
    { key: "vignette", label: t("sliders.vignette"), min: 0, max: 80, unit: "%" },
    { key: "grain", label: t("sliders.grain"), min: 0, max: 40, unit: "" },
  ];

  return (
    <div className="rounded-2xl border border-white/10 bg-[#121110] p-4 shadow-2xl sm:p-5">
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Studio Control Rail */}
        <div className="flex flex-col justify-between gap-4 rounded-xl border border-white/[0.08] bg-[#0b0a09] p-4 lg:col-span-4">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.14em] text-[#a7f175]">
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                <span>{t("badge")}</span>
              </div>
              <button
                type="button"
                onClick={handleResetAll}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2 py-1 text-xs text-[#b7b2a9] hover:border-white/25 hover:text-white"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                <span>{t("reset")}</span>
              </button>
            </div>

            {/* Live RGB / Luminance Histogram */}
            <div className="mt-3 rounded-xl border border-white/[0.08] bg-[#070706] p-2">
              <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8d887f]">
                <span>{t("histogram")}</span>
                <span className="font-mono text-[#a7f175]" translate="no">
                  R·G·B·L
                </span>
              </div>
              <canvas
                ref={histCanvasRef}
                width={256}
                height={52}
                className="h-[52px] w-full rounded"
                aria-label="Live RGB luminance histogram"
              />
            </div>

            {/* Presets */}
            <div className="mt-3 flex flex-wrap gap-1.5">
              {STUDIO_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => handlePresetClick(preset)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    activePreset === preset.label
                      ? "border-[#a7f175]/60 bg-[#a7f175]/15 text-[#a7f175]"
                      : "border-white/10 bg-white/[0.04] text-[#dfd9ce] hover:border-white/25 hover:text-white"
                  }`}
                >
                  <span>{presetLabelMap[preset.label] || preset.label}</span>
                </button>
              ))}
            </div>

            {/* Non-Destructive Sliders */}
            <div className="mt-3.5 max-h-[280px] space-y-2.5 overflow-y-auto pr-1">
              {sliders.map((s) => (
                <label key={s.key} className="block">
                  <div className="mb-0.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-[#d6d1c8]">
                      {s.label}
                    </span>
                    <span className="font-mono text-[#a7f175]" translate="no">
                      {settings[s.key] > 0 && s.min < 0 ? "+" : ""}
                      {settings[s.key]}
                      {s.unit}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={s.min}
                    max={s.max}
                    value={settings[s.key]}
                    onChange={(e) => {
                      setActivePreset("Custom");
                      setSettings((prev) => ({
                        ...prev,
                        [s.key]: Number(e.target.value),
                      }));
                    }}
                    className="h-1.5 w-full cursor-pointer appearance-none rounded-lg bg-white/15 accent-[#a7f175]"
                  />
                </label>
              ))}
            </div>

            {/* Geometry & Aspect Crop */}
            <div className="mt-3.5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#a8a39b]">
                  <Crop className="size-3 text-[#a7f175]" aria-hidden="true" />
                  <span>{t("transformCrop")}</span>
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label="Rotate 90 degrees left"
                    onClick={() =>
                      setTransform((prev) => ({
                        ...prev,
                        rotation: (((prev.rotation + 270) % 360) as 0 | 90 | 180 | 270),
                      }))
                    }
                    className="grid size-7 place-items-center rounded-md border border-white/10 bg-white/[0.04] text-[#dfd9ce] hover:border-white/30 hover:text-white"
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Rotate 90 degrees right"
                    onClick={() =>
                      setTransform((prev) => ({
                        ...prev,
                        rotation: (((prev.rotation + 90) % 360) as 0 | 90 | 180 | 270),
                      }))
                    }
                    className="grid size-7 place-items-center rounded-md border border-white/10 bg-white/[0.04] text-[#dfd9ce] hover:border-white/30 hover:text-white"
                  >
                    <RotateCw className="size-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Flip horizontally"
                    onClick={() =>
                      setTransform((prev) => ({ ...prev, flipH: !prev.flipH }))
                    }
                    className={`grid size-7 place-items-center rounded-md border transition ${
                      transform.flipH
                        ? "border-[#a7f175]/60 bg-[#a7f175]/15 text-[#a7f175]"
                        : "border-white/10 bg-white/[0.04] text-[#dfd9ce] hover:border-white/30 hover:text-white"
                    }`}
                  >
                    <FlipHorizontal2 className="size-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label="Flip vertically"
                    onClick={() =>
                      setTransform((prev) => ({ ...prev, flipV: !prev.flipV }))
                    }
                    className={`grid size-7 place-items-center rounded-md border transition ${
                      transform.flipV
                        ? "border-[#a7f175]/60 bg-[#a7f175]/15 text-[#a7f175]"
                        : "border-white/10 bg-white/[0.04] text-[#dfd9ce] hover:border-white/30 hover:text-white"
                    }`}
                  >
                    <FlipVertical2 className="size-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {CROP_RATIOS.map((ratio) => (
                  <button
                    key={ratio.id}
                    type="button"
                    onClick={() =>
                      setTransform((prev) => ({ ...prev, cropRatio: ratio.id }))
                    }
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium transition ${
                      transform.cropRatio === ratio.id
                        ? "border-[#a7f175]/60 bg-[#a7f175]/15 text-[#a7f175]"
                        : "border-white/10 bg-white/[0.03] text-[#c8c3ba] hover:text-white"
                    }`}
                  >
                    <span translate={ratio.id === "original" ? undefined : "no"}>
                      {ratio.id === "original" ? t("originalRatio") : ratio.label}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Export Format + Actions */}
          <div className="space-y-2.5 border-t border-white/10 pt-3">
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1">
                {(["png", "jpg", "webp"] as ExportFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setExportFormat(fmt)}
                    className={`rounded-md border px-2 py-1 text-[11px] font-bold uppercase transition ${
                      exportFormat === fmt
                        ? "border-[#a7f175]/60 bg-[#a7f175]/15 text-[#a7f175]"
                        : "border-white/10 bg-white/[0.04] text-[#b7b2a9] hover:text-white"
                    }`}
                  >
                    <span translate="no">{fmt}</span>
                  </button>
                ))}
              </div>
              {exportFormat !== "png" && (
                <label className="flex items-center gap-1.5 text-[11px] text-[#b7b2a9]">
                  <span>{t("quality")}</span>
                  <input
                    type="range"
                    min={70}
                    max={100}
                    value={exportQuality}
                    onChange={(e) => setExportQuality(Number(e.target.value))}
                    className="h-1 w-16 accent-[#a7f175]"
                  />
                  <span className="font-mono text-[#a7f175]" translate="no">
                    {exportQuality}%
                  </span>
                </label>
              )}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs font-semibold text-white transition hover:bg-white/[0.12]"
              >
                <Upload className="size-3.5" aria-hidden="true" />
                <span>{t("uploadPhoto")}</span>
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#a7f175] px-3 py-2 text-xs font-bold text-[#0c100b] transition hover:bg-[#baf690]"
              >
                <Download className="size-3.5" aria-hidden="true" />
                <span>{t("exportLabel", { format: exportFormat.toUpperCase() })}</span>
              </button>
            </div>
            {onSendToAi && (
              <button
                type="button"
                disabled={isSendingToAi}
                onClick={async () => {
                  if (sendingToAiRef.current) return;
                  sendingToAiRef.current = true;
                  setIsSendingToAi(true);
                  const aiPrompt =
                    "Enhance studio lighting, recover highlight and shadow detail naturally, neutralize color cast, and preserve crisp editorial skin and surface texture";
                  let gradedFile: File | undefined;
                  let sourceCanvas: HTMLCanvasElement | undefined;
                  let gradedCanvas: HTMLCanvasElement | undefined;
                  try {
                    const img = imgRef.current;
                    if (img && img.complete && img.naturalWidth > 0) {
                      sourceCanvas = renderTransformedSource(img, transform, 1600);
                      gradedCanvas = renderGradedCanvas(sourceCanvas, settings);
                      const blob = await new Promise<Blob | null>((resolve) =>
                        gradedCanvas!.toBlob(resolve, "image/webp", 0.92),
                      );
                      if (blob) {
                        gradedFile = new File([blob], "pixel-lab-graded.webp", {
                          type: "image/webp",
                        });
                      }
                    }
                  } catch {
                    // Non-fatal: still hand off prompt even if canvas export fails.
                  } finally {
                    if (sourceCanvas) {
                      sourceCanvas.width = 0;
                      sourceCanvas.height = 0;
                    }
                    if (gradedCanvas) {
                      gradedCanvas.width = 0;
                      gradedCanvas.height = 0;
                    }
                    sendingToAiRef.current = false;
                    setIsSendingToAi(false);
                  }
                  trackAnalyticsEvent("PixelLabSendToAiClicked", {
                    hasImageHandoff: Boolean(gradedFile),
                  });
                  onSendToAi(aiPrompt, gradedFile);
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#a7f175]/35 bg-[#a7f175]/10 px-3 py-2 text-xs font-semibold text-[#a7f175] transition hover:bg-[#a7f175]/20 disabled:opacity-50"
              >
                <Sparkles className="size-3.5" aria-hidden="true" />
                <span>{t("sendToAi")}</span>
              </button>
            )}
            {!isPaidUser && (
              <button
                type="button"
                onClick={() => {
                  trackAnalyticsEvent("PixelLabUpgradeClicked", {
                    source: "pixel_lab_export_bar",
                  });
                  setShowPricingModal(true);
                }}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-[#e6f9d8] transition hover:border-[#a7f175]/50 hover:bg-[#a7f175]/10"
              >
                <span>
                  {t("upgradeProCta", {
                    defaultMessage: "Unlock Cloud AI Pro",
                  })}
                </span>
                <span
                  translate="no"
                  className="notranslate rounded bg-[#a7f175]/20 px-1.5 py-0.5 text-[10px] font-black text-[#a7f175]"
                >
                  $4.99
                </span>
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

        {/* Right Live Darkroom Stage */}
        <div className="flex flex-col justify-between gap-3 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#a8a39b]">
            <div className="flex flex-wrap items-center gap-1.5">
              <span>{t("sampleFrames")}</span>
              {SAMPLE_FRAMES.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  onClick={() => {
                    replaceImageSrc(sample.src, false);
                    setTransform(DEFAULT_TRANSFORM);
                  }}
                  className={`rounded-lg px-2.5 py-1 font-medium transition ${
                    imageSrc === sample.src
                      ? "border border-[#a7f175]/50 bg-[#a7f175]/15 text-[#a7f175]"
                      : "border border-white/10 bg-white/[0.04] text-[#c8c3ba] hover:text-white"
                  }`}
                >
                  <span>{sampleLabelMap[sample.label] || sample.label}</span>
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setSplitEnabled((v) => !v)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-medium transition ${
                  splitEnabled && !compareOriginal
                    ? "border-[#a7f175]/60 bg-[#a7f175]/15 text-[#a7f175]"
                    : "border-white/15 bg-white/[0.05] text-[#e5e0d8]"
                }`}
              >
                <SplitSquareHorizontal className="size-3.5" aria-hidden="true" />
                <span>{t("splitCurtain")}</span>
              </button>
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
                <span>
                  {compareOriginal ? t("viewingOriginal") : t("holdOriginal")}
                </span>
              </button>
            </div>
          </div>

          <div
            ref={stageRef}
            dir="ltr"
            className="relative flex min-h-[320px] items-center justify-center overflow-hidden rounded-xl border border-white/10 bg-[#070706] p-2 sm:min-h-[460px]"
          >
            <div
              className={`relative inline-block max-w-full select-none ${
                splitEnabled && !compareOriginal ? "cursor-ew-resize touch-none" : ""
              }`}
              onPointerDown={(e) => {
                if (!splitEnabled || compareOriginal) return;
                draggingSplitRef.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                updateSplitFromPointer(e.clientX);
              }}
              onPointerMove={(e) => {
                if (!draggingSplitRef.current) return;
                updateSplitFromPointer(e.clientX);
              }}
              onPointerUp={(e) => {
                if (!draggingSplitRef.current) return;
                draggingSplitRef.current = false;
                try {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                } catch {
                  // Ignore if capture already released
                }
              }}
              onPointerCancel={() => {
                draggingSplitRef.current = false;
              }}
            >
              <canvas
                ref={canvasRef}
                className="block max-h-[480px] w-auto max-w-full rounded-lg object-contain"
                aria-label="Live AffinityStudio Pixel Darkroom preview canvas"
              />
              {splitEnabled && !compareOriginal && (
                <>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 w-0.5 bg-[#a7f175] shadow-[0_0_12px_rgba(167,241,117,0.7)]"
                    style={{ left: `${splitPercent}%` }}
                  >
                    <div className="absolute left-1/2 top-1/2 grid size-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-[#0c100b] bg-[#a7f175] text-[10px] font-black text-[#0c100b] shadow-lg">
                      <span translate="no">↔</span>
                    </div>
                  </div>
                  <span className="pointer-events-none absolute left-2.5 top-2.5 rounded-md bg-black/75 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-white/85 backdrop-blur-xs">
                    <span>{t("originalBadge")}</span>
                  </span>
                  <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-md bg-[#a7f175] px-2 py-0.5 text-[10px] font-black uppercase tracking-[0.14em] text-[#0c100b]">
                    <span>{t("gradedBadge")}</span>
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#8d887f]">
            <span>{t("footerNote")}</span>
            {imageDims && (
              <span className="font-mono text-[#b7b2a9]" translate="no">
                {imageDims.w} × {imageDims.h} px · {transform.cropRatio}
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
