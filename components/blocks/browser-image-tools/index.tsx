"use client";

import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type PointerEvent } from "react";
import { AlertCircle, Brush, CheckCircle2, Download, Images, ImageUp, Loader2, Plus, RotateCcw, Sparkles, Trash2, Undo2, Upload, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getBrowserUpscaleConcurrency, getBrowserUpscaleInputPixelLimit, getBrowserUpscalePlan, upscaleImageInBrowser, type BrowserUpscaleFormat, type BrowserUpscaleScale } from "@/lib/browser-image-upscaler";
import { removeBackgroundLocally, removeWatermarkLocally } from "@/lib/browser-tool-workers";
import { recordBrowserToolEvent } from "@/lib/browser-tool-telemetry";
import { trackAnalyticsEvent } from "@/lib/analytics";
import { useAppContext } from "@/contexts/app";
import CutoutEditor from "./cutout-editor";

export type BrowserToolMode = "upscale" | "background" | "watermark";
type Status = "ready" | "queued" | "processing" | "completed" | "failed";
type MaskPoint = { x: number; y: number; size: number; stroke: string };
type Item = {
  id: string;
  file: File;
  previewUrl: string;
  outputUrl?: string;
  outputBlob?: Blob;
  status: Status;
  error?: string;
  width?: number;
  height?: number;
  outputWidth?: number;
  outputHeight?: number;
  outputFormat?: BrowserUpscaleFormat;
  outputScale?: number;
  backgroundFill?: string;
  requestId?: string;
  mask: MaskPoint[];
};

const TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function makeBlob(canvas: HTMLCanvasElement, type = "image/png"): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Image export failed")), type));
}

async function imageSize(file: File) {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const image = new Image();
      let settled = false;
      const timeout = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error("SOURCE_IMAGE_DECODE_FAILED"));
      }, 30_000);
      const cleanup = () => {
        window.clearTimeout(timeout);
        image.onload = null;
        image.onerror = null;
        image.removeAttribute("src");
      };
      image.onload = () => {
        if (settled) return;
        settled = true;
        const width = image.naturalWidth, height = image.naturalHeight;
        cleanup();
        width && height ? resolve({ width, height }) : reject(new Error("SOURCE_IMAGE_DECODE_FAILED"));
      };
      image.onerror = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error("SOURCE_IMAGE_DECODE_FAILED"));
      };
      image.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function maskBlob(file: File, points: MaskPoint[]) {
  const { width, height } = await imageSize(file);
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create mask");
  context.fillStyle = "#000";
  context.fillRect(0, 0, width, height);
  context.fillStyle = "#fff";
  for (const point of points) {
    context.beginPath();
    context.arc(point.x * width / 100, point.y * height / 100, point.size * width / 200, 0, Math.PI * 2);
    context.fill();
  }
  try {
    return await makeBlob(canvas);
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

async function withBackground(blob: Blob, fill: string) {
  if (fill === "transparent") return blob;
  const url = URL.createObjectURL(blob);
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const element = new Image();
    element.onload = () => resolve(element);
    element.onerror = () => reject(new Error("Unable to decode image"));
    element.src = url;
  }).catch((error) => { URL.revokeObjectURL(url); throw error; });
  let canvas: HTMLCanvasElement | undefined;
  try {
    canvas = document.createElement("canvas");
    canvas.width = image.naturalWidth; canvas.height = image.naturalHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable");
    context.fillStyle = fill;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0);
    return await makeBlob(canvas);
  } finally {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    URL.revokeObjectURL(url);
  }
}

export default function BrowserImageTool({
  mode,
  onContinueInAi,
}: {
  mode: BrowserToolMode;
  onContinueInAi?: (prompt: string, file?: File) => void;
}) {
  const t = useTranslations("browser_tools");
  const { user, setShowPricingModal } = useAppContext();
  const isPaidUser = Boolean(user?.credits?.is_recharged);
  const maxItems = mode === "upscale" ? 5 : mode === "background" ? 4 : 10;
  const maxBytes = mode === "watermark" ? 10 * 1024 * 1024 : 20 * 1024 * 1024;
  const inputRef = useRef<HTMLInputElement>(null);
  const itemsRef = useRef<Item[]>([]);
  const runningRef = useRef(false);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<MaskPoint | null>(null);
  const strokeRef = useRef("");
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const [running, setRunning] = useState(false);
  const [scale, setScale] = useState<BrowserUpscaleScale>(2);
  const [format, setFormat] = useState<BrowserUpscaleFormat>("png");
  const [mobile, setMobile] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [brushSize, setBrushSize] = useState(42);
  const [fill, setFill] = useState("transparent");
  const [cutoutId, setCutoutId] = useState("");
  const editing = items.find((item) => item.id === editingId);
  const cutout = items.find((item) => item.id === cutoutId);
  const completed = items.filter((item) => item.status === "completed" && item.outputBlob);
  const failed = items.filter((item) => item.status === "failed");
  const processable = items.filter((item) => item.status === "ready" || item.status === "failed");
  const useBatchTableView = !mobile && items.length >= 5;

  useEffect(() => { itemsRef.current = items; }, [items]);
  useEffect(() => {
    const query = matchMedia("(max-width: 767px)");
    const sync = () => setMobile(query.matches);
    sync(); query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  useEffect(() => () => {
    itemsRef.current.forEach((item) => {
      URL.revokeObjectURL(item.previewUrl);
      if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
    });
  }, []);

  const update = (id: string, patch: Partial<Item>) =>
    setItems((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));
  const discard = (item: Item) => {
    URL.revokeObjectURL(item.previewUrl);
    if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
  };
  const remove = (id: string) => {
    if (runningRef.current) return;
    setItems((current) => { const item = current.find((value) => value.id === id); if (item) discard(item); return current.filter((value) => value.id !== id); });
  };
  const clear = () => {
    if (runningRef.current) return;
    setItems((current) => { current.forEach(discard); return []; });
  };
  const addFiles = async (files: File[]) => {
    if (runningRef.current) return;
    const remaining = maxItems - itemsRef.current.length;
    const added: Item[] = [];
    for (const file of files.slice(0, Math.max(0, remaining))) {
      if (!TYPES.has(file.type)) { toast.error(`${file.name}: ${t("file_type_error")}`); continue; }
      if (!file.size) { toast.error(t("image_open_failed")); continue; }
      if (file.size > maxBytes) { toast.error(`${file.name}: ${t("file_size_error", { size: maxBytes / 1024 / 1024 })}`); continue; }
      try {
        const dimensions = await imageSize(file);
        added.push({
          id: crypto.randomUUID(), file, previewUrl: URL.createObjectURL(file),
          status: "ready", mask: [], backgroundFill: fill, ...dimensions,
        });
      } catch { toast.error(t("image_open_failed")); }
    }
    if (files.length > remaining) toast.error(t("batch_limit", { max: maxItems }));
    if (added.length) setItems((current) => {
      const accepted = added.slice(0, maxItems - current.length);
      added.slice(accepted.length).forEach(discard);
      const next = [...current, ...accepted];
      itemsRef.current = next;
      return next;
    });
  };
  const onInput = (event: ChangeEvent<HTMLInputElement>) => {
    void addFiles(Array.from(event.target.files || []));
    event.target.value = "";
  };
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault(); setDragging(false); void addFiles(Array.from(event.dataTransfer.files));
  };

  const addMaskPoint = (event: PointerEvent<HTMLDivElement>) => {
    if (!editing) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const point = {
      x: Math.max(0, Math.min(100, (event.clientX - bounds.left) / bounds.width * 100)),
      y: Math.max(0, Math.min(100, (event.clientY - bounds.top) / bounds.height * 100)),
      size: brushSize / bounds.width * 100,
      stroke: strokeRef.current,
    };
    const previous = lastPointRef.current;
    const points: MaskPoint[] = [];
    if (!previous) points.push(point);
    else {
      const distance = Math.hypot(point.x - previous.x, point.y - previous.y);
      const steps = Math.max(1, Math.ceil(distance / Math.max(0.4, point.size / 4)));
      for (let index = 1; index <= steps; index++) {
        const ratio = index / steps;
        points.push({ x: previous.x + (point.x - previous.x) * ratio, y: previous.y + (point.y - previous.y) * ratio, size: point.size, stroke: point.stroke });
      }
    }
    lastPointRef.current = point;
    setItems((current) => current.map((item) => item.id === editing.id ? { ...item, mask: [...item.mask, ...points] } : item));
  };

  const processOne = async (item: Item) => {
    const started = performance.now();
    const requestId = crypto.randomUUID();
    const common = {
      requestId, operation: mode,
      inputWidth: item.width, inputHeight: item.height, sourceBytes: item.file.size,
      ...(mode === "upscale" ? { scale, outputFormat: format } : {}),
    };
    update(item.id, { status: "processing", error: undefined, requestId });
    recordBrowserToolEvent({ ...common, eventType: "processing_started", modelTier: mode === "upscale" ? "canvas-upscale-v2" : undefined });
    try {
      let blob: Blob;
      let modelTier = "canvas-upscale-v2";
      let runtimeWarm: boolean | undefined;
      let actualScale: number = scale;
      let width = item.width || 0, height = item.height || 0;
      const onAttemptFailed = (error: Error, attempt: number) => recordBrowserToolEvent({
        ...common, eventType: "attempt_failed", attempt,
        durationMs: Math.round(performance.now() - started), error,
      });
      if (mode === "upscale") {
        const result = await upscaleImageInBrowser(item.file, format, scale, { isMobile: mobile, fitLargeImages: true });
        blob = result.blob; width = result.outputWidth; height = result.outputHeight;
        actualScale = Number(result.actualScale.toFixed(2));
        if (result.adjusted) modelTier = "canvas-upscale-v2-adaptive";
      } else if (mode === "background") {
        const result = await removeBackgroundLocally(item.file, onAttemptFailed);
        blob = result.blob; modelTier = result.modelTier; runtimeWarm = result.runtimeWarm;
      } else {
        if (!item.mask.length) throw new Error(t("select_watermark"));
        const result = await removeWatermarkLocally(item.file, await maskBlob(item.file, item.mask), onAttemptFailed);
        blob = result.blob; modelTier = result.modelTier; runtimeWarm = result.runtimeWarm;
      }
      const outputUrl = URL.createObjectURL(blob);
      update(item.id, { status: "completed", outputBlob: blob, outputUrl, outputWidth: width, outputHeight: height,
        ...(mode === "upscale" ? { outputFormat: format, outputScale: actualScale } : {}) });
      recordBrowserToolEvent({ ...common, eventType: "processing_completed", modelTier, runtimeWarm,
        outputWidth: width, outputHeight: height, outputBytes: blob.size,
        durationMs: Math.round(performance.now() - started) });
      trackAnalyticsEvent("browser_tool_completed", {
        tool: mode,
        model_tier: modelTier,
        scale: mode === "upscale" ? actualScale : undefined,
        output_format: mode === "upscale" ? format : "png",
        duration_ms: Math.round(performance.now() - started),
      });
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message.toLowerCase() : "";
      const displayError = /source_image|decode image|unable to read image/.test(message)
        ? t("image_open_failed")
        : /memory|allocation|out of bounds/i.test(message)
          ? t("memory_failed")
          : t("processing_failed");
      update(item.id, { status: "failed", error: displayError });
      recordBrowserToolEvent({ ...common, eventType: "processing_failed", error,
        durationMs: Math.round(performance.now() - started) });
      return false;
    }
  };
  const processBatch = async (targets = processable) => {
    if (runningRef.current || !targets.length) return;
    if (mode === "watermark") {
      const unmarked = targets.find((item) => !item.mask.length);
      if (unmarked) { setEditingId(unmarked.id); toast.error(t("select_watermark")); return; }
    }
    runningRef.current = true; setRunning(true);
    targets.forEach((item) => update(item.id, { status: "queued", error: undefined }));
    try {
      const concurrency = mode === "upscale"
        ? getBrowserUpscaleConcurrency(scale, mobile, targets.map((item) => ({ width: item.width, height: item.height })))
        : 1;
      let index = 0;
      let succeeded = 0;
      await Promise.all(Array.from({ length: Math.min(concurrency, targets.length) }, async () => {
        while (index < targets.length) {
          if (await processOne(targets[index++])) succeeded++;
        }
      }));
      if (succeeded === targets.length) toast.success(t("complete"));
      else toast.error(t("batch_partial", { completed: succeeded, total: targets.length }));
    } finally { runningRef.current = false; setRunning(false); }
  };
  const download = async (item: Item) => {
    if (!item.outputBlob) return;
    try {
      const blob = mode === "background" ? await withBackground(item.outputBlob, item.backgroundFill || fill) : item.outputBlob;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `affinitystudio-${mode}-${item.file.name.replace(/\.[^.]+$/, "")}.${mode === "upscale" ? item.outputFormat || format : "png"}`;
      link.click();
      trackAnalyticsEvent("browser_tool_downloaded", {
        tool: mode,
        output_format: mode === "upscale" ? item.outputFormat || format : "png",
      });
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch { toast.error(t("processing_failed")); }
  };
  const downloadAll = async () => {
    if (completed.length > 1 && !isPaidUser) {
      trackAnalyticsEvent("BrowserToolUpgradeClicked", {
        tool: mode,
        trigger: "download_all",
        completed: completed.length,
      });
      setShowPricingModal(true);
      return;
    }
    for (const item of completed) {
      await download(item);
      if (completed.length > 1) await new Promise((resolve) => window.setTimeout(resolve, 300));
    }
  };
  const titles = { upscale: t("upscale_title"), background: t("background_title"), watermark: t("watermark_title") };
  const descriptions = { upscale: t("upscale_description"), background: t("background_description"), watermark: t("watermark_description") };

  return (
    <div className="overflow-hidden rounded-[1.75rem] border border-border bg-background/70 shadow-2xl">
      <div className="grid min-h-[34rem] lg:grid-cols-[0.93fr_1.07fr]">
        <div className="min-w-0 border-b border-border p-4 sm:p-6 lg:border-b-0 lg:border-r lg:p-7">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="flex items-center gap-2 text-lg font-extrabold text-foreground">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/15 text-primary"><Images className="h-5 w-5" /></span>
                <span>{titles[mode]}</span>
              </h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground"><span>{descriptions[mode]}</span></p>
            </div>
            {items.length > 0 && <button type="button" disabled={running} onClick={clear} className="min-h-11 shrink-0 px-2 text-xs font-semibold text-muted-foreground hover:text-foreground disabled:opacity-40"><span>{t("clear_all")}</span></button>}
          </div>
          <input ref={inputRef} data-testid="browser-tool-file-input" type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" onChange={onInput} />
          <div onDragEnter={(event) => { event.preventDefault(); if (!running) setDragging(true); }} onDragOver={(event) => event.preventDefault()} onDragLeave={(event) => { event.preventDefault(); if (event.currentTarget === event.target) setDragging(false); }} onDrop={onDrop}
            className={`mt-5 rounded-2xl border border-dashed px-5 py-8 text-center transition sm:py-10 ${dragging ? "border-primary bg-primary/10" : "border-border bg-card/40 hover:border-primary/60 hover:bg-primary/5"}`}>
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-primary/10 text-primary"><Upload className="h-6 w-6" /></span>
            <p className="mt-4 font-bold text-foreground"><span>{t("drop_title")}</span></p>
            <p className="mt-1 text-xs leading-5 text-muted-foreground"><span>{t("drop_hint", { size: maxBytes / 1024 / 1024, max: maxItems })}</span></p>
            <Button type="button" variant="outline" disabled={running || items.length >= maxItems} onClick={() => inputRef.current?.click()} className="mt-4 min-h-11 rounded-xl border-border bg-card text-foreground hover:bg-primary/10">
              <Plus className="mr-2 h-4 w-4" /><span>{t("add_images")}</span>
            </Button>
          </div>
          {items.length > 0 && <div className="mt-4">
            <div className="mb-2 flex justify-between text-xs font-semibold text-muted-foreground"><span>{t("selected_count", { count: items.length })}</span><span>{t("max_batch", { max: maxItems })}</span></div>
            {useBatchTableView ? <div className="max-h-[24rem] overflow-y-auto rounded-xl border border-border bg-card/40">
              <table className="w-full table-fixed text-left text-xs">
                <thead className="sticky top-0 z-10 bg-card text-[11px] font-bold text-muted-foreground"><tr><th className="w-[56%] px-3 py-2"><span>{t("batch_file")}</span></th><th className="w-[22%] px-2 py-2"><span>{t("batch_status")}</span></th><th className="w-[22%] px-2 py-2 text-right"><span>{t("batch_action")}</span></th></tr></thead>
                <tbody className="divide-y divide-border">{items.map((item) => <tr key={item.id}>
                  <td className="px-3 py-2"><div className="flex min-w-0 items-center gap-2"><img src={item.outputUrl || item.previewUrl} alt="" className="h-10 w-12 shrink-0 rounded object-cover" /><div className="min-w-0"><p className="notranslate truncate font-semibold text-foreground" translate="no" title={item.file.name}>{item.file.name}</p><p className="notranslate text-[10px] text-muted-foreground" translate="no">{item.width} × {item.height} · {(item.file.size / 1024 / 1024).toFixed(1)} MB</p></div></div></td>
                  <td className="px-2 py-2 text-muted-foreground"><span>{t(`status_${item.status}`)}</span></td>
                  <td className="px-2 py-2"><div className="flex justify-end gap-1">{mode === "watermark" && !running && <button type="button" onClick={() => setEditingId(item.id)} aria-label={item.mask.length ? t("edit_mask") : t("mark_watermark")} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-primary/10"><Brush className="h-4 w-4" /></button>}{item.status === "completed" && <button type="button" onClick={() => void download(item)} aria-label={t("download")} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-primary/10"><Download className="h-4 w-4" /></button>}{item.status === "failed" && <button type="button" onClick={() => void processBatch([item])} aria-label={t("retry")} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-primary/10"><RotateCcw className="h-4 w-4" /></button>}<button type="button" onClick={() => remove(item.id)} disabled={running} aria-label={t("remove_image")} className="grid h-8 w-8 place-items-center rounded-lg hover:bg-destructive/10 disabled:opacity-40"><X className="h-4 w-4" /></button></div></td>
                </tr>)}</tbody>
              </table>
            </div> : <div className="grid max-h-[18rem] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
              {items.map((item) => <div key={item.id} className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-border bg-black">
                <img src={item.previewUrl} alt={item.file.name} className="h-full w-full object-cover" />
                {mode === "watermark" && !running && <button type="button" onClick={() => setEditingId(item.id)} aria-label={item.mask.length ? t("edit_mask") : t("mark_watermark")} className="absolute left-1.5 top-1.5 flex min-h-10 items-center gap-1 rounded-full bg-black/75 px-2 text-[10px] font-bold text-white backdrop-blur hover:bg-primary hover:text-primary-foreground"><Brush className="h-4 w-4" /><span className="hidden sm:inline">{item.mask.length ? t("edit_mask") : t("mark_watermark")}</span></button>}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-2 pb-2 pt-7"><span className="flex items-center gap-1.5 truncate text-[11px] font-semibold text-white">{item.status === "completed" ? <CheckCircle2 className="h-3.5 w-3.5 text-primary" /> : item.status === "failed" ? <AlertCircle className="h-3.5 w-3.5 text-red-300" /> : item.status !== "ready" ? <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" /> : null}<span>{t(`status_${item.status}`)}</span></span></div>
                {!running && <button type="button" onClick={() => remove(item.id)} aria-label={t("remove_image")} className="absolute right-1.5 top-1.5 grid h-10 w-10 place-items-center rounded-full bg-black/70 text-white sm:opacity-0 sm:group-hover:opacity-100"><X className="h-4 w-4" /></button>}
              </div>)}
            </div>}
          </div>}
          {mode === "upscale" && <div className="mt-5 rounded-2xl border border-border bg-card/50 p-4">
            <div className="grid gap-4 sm:grid-cols-3 sm:divide-x sm:divide-border">
              <fieldset className="space-y-2 sm:pr-4"><legend className="text-sm font-bold text-foreground"><span>{t("resolution")}</span></legend><div className="flex gap-4">{([2, 4] as const).map((value) => { const locked = value === 4 && !isPaidUser; return <label key={value} className="flex cursor-pointer items-center gap-1.5 text-sm text-foreground"><input type="radio" name="browser-upscale-scale" checked={scale === value} disabled={running} onChange={() => { if (locked) { trackAnalyticsEvent("BrowserToolUpgradeClicked", { tool: mode, trigger: "upscale_4x" }); setShowPricingModal(true); return; } setScale(value); }} className="accent-primary" /><span className="notranslate" translate="no">{value}×</span>{locked && <span className="notranslate rounded bg-[#a7f175]/20 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#a7f175]" translate="no">PRO</span>}</label>; })}</div></fieldset>
              <div className="flex items-center justify-between text-sm font-semibold text-foreground sm:flex-col sm:items-start sm:px-4"><span>{t("processing_mode")}</span><span className="flex items-center gap-1 text-xs text-primary"><span aria-hidden="true">●</span><span>{t("local_zero")}</span></span></div>
              <label className="flex items-center justify-between gap-2 text-sm font-semibold text-foreground sm:flex-col sm:items-start sm:pl-4"><span>{t("output_format")}</span><select value={format} disabled={running} onChange={(event) => setFormat(event.target.value as BrowserUpscaleFormat)} className="rounded-lg border border-border bg-background px-2 py-1 text-sm text-foreground"><option value="png">PNG</option><option value="jpg">JPG</option><option value="webp">WebP</option></select></label>
            </div>
            <p className="mt-4 border-t border-border pt-3 text-xs leading-5 text-muted-foreground"><span>{t("upscale_private", { scale, megapixels: getBrowserUpscaleInputPixelLimit(scale, mobile) / 1_000_000 })}</span></p>
            <p className="mt-2 text-xs leading-5 text-muted-foreground"><span>{t("upscale_auto_fit")}</span></p>
            {items.filter(item => item.status !== "completed" && item.width && item.height).map(item => {
              const plan = getBrowserUpscalePlan(item.width!, item.height!, scale, mobile);
              return plan.adjusted ? <p key={item.id} className="mt-2 break-words text-xs leading-5 text-primary"><span className="notranslate" translate="no">{item.file.name}</span>{" "}<span>{t("upscale_fit_notice", { width: plan.outputWidth, height: plan.outputHeight, scale: Number(plan.actualScale.toFixed(2)) })}</span>{plan.actualScale < 1 && <span>{" "}{t("upscale_reduced_notice")}</span>}</p> : null;
            })}
          </div>}
          {mode === "background" && <div className="mt-5 rounded-2xl border border-border bg-card/50 p-4">
            <p className="text-sm font-bold text-foreground"><span>{t("background_fill")}</span></p>
            <div className="mt-3 flex flex-wrap gap-2">{[["transparent", t("transparent")], ["#ffffff", t("white")], ["#000000", t("black")]].map(([value, label]) => <button key={value} type="button" onClick={() => { setFill(value); setItems((current) => current.map((item) => ({ ...item, backgroundFill: value }))); }} className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${fill === value ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground"}`}><span>{label}</span></button>)}</div>
            <p className="mt-3 text-xs text-muted-foreground"><span>{t("background_model_hint")}</span></p>
          </div>}
          <div className="mt-4 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs font-semibold text-muted-foreground"><span>{t("zero_credits")}</span></p>
            <div className="flex flex-wrap gap-2 sm:justify-end">{failed.length > 1 && <Button type="button" variant="outline" disabled={running} onClick={() => void processBatch(failed)} className="min-h-11 rounded-xl border-border"><RotateCcw className="mr-1.5 h-4 w-4" /><span>{t("retry_failed")}</span></Button>}<Button type="button" disabled={running || !processable.length} onClick={() => void processBatch()} className="min-h-11 flex-1 rounded-xl bg-primary px-5 font-black text-primary-foreground hover:bg-primary/90 sm:flex-none">{running ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}<span>{running ? t("processing") : t("process_batch")}</span></Button></div>
          </div>
        </div>
        <div className="min-w-0 bg-primary/[0.025] p-4 sm:p-6 lg:p-7">
          <div className="flex flex-col items-start gap-3 sm:flex-row sm:justify-between"><div><div className="flex items-center gap-2 text-lg font-extrabold text-foreground"><span className="grid h-9 w-9 place-items-center rounded-xl bg-primary/15 text-primary"><ImageUp className="h-5 w-5" /></span><span>{t("results_title")}</span></div><p className="mt-2 text-sm leading-6 text-muted-foreground"><span>{t("results_description")}</span></p></div>{completed.length > 1 && <Button type="button" variant="outline" size="sm" onClick={() => void downloadAll()} className="min-h-11 shrink-0 border-border text-foreground"><Download className="mr-1 h-4 w-4" /><span>{t("download_all")}</span>{!isPaidUser && <span className="notranslate ml-1.5 rounded bg-[#a7f175]/20 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-[#a7f175]" translate="no">PRO</span>}</Button>}</div>
          {items.length === 0 ? <button type="button" onClick={() => inputRef.current?.click()} className="mt-5 grid min-h-[27rem] w-full cursor-pointer place-items-center rounded-2xl border border-dashed border-border bg-background/40 p-8 text-center transition hover:border-primary/60 hover:bg-primary/[0.04]"><div><Images className="mx-auto h-9 w-9 text-primary/50" /><p className="mt-4 text-sm text-muted-foreground"><span>{t("result_empty")}</span></p></div></button> : <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {items.map((item) => <div key={item.id} className="overflow-hidden rounded-2xl border border-border bg-background/60">
              <div className="relative aspect-[4/3] overflow-hidden bg-black"><img src={item.outputUrl || item.previewUrl} alt={item.file.name} className={`h-full w-full object-contain ${item.outputUrl || item.status === "failed" ? "" : "opacity-30 blur-[1px]"}`} />{item.status !== "completed" && <div className="absolute inset-0 grid place-items-center bg-black/30 p-4 text-center backdrop-blur-[1px]">{item.status === "failed" ? <div><AlertCircle className="mx-auto h-6 w-6 text-red-300" /><p className="mt-2 text-xs text-red-100"><span>{item.error}</span></p></div> : item.status === "ready" ? <span className="rounded-full bg-black/60 px-3 py-1.5 text-xs text-white"><span>{t("status_ready")}</span></span> : <div><Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" /><p className="mt-2 text-xs text-white"><span>{t(`status_${item.status}`)}</span></p></div>}</div>}</div>
              <div className="flex items-center justify-between gap-2 p-3"><div className="min-w-0"><p className="notranslate truncate text-xs font-bold text-foreground" translate="no">{item.file.name}</p><p className="mt-0.5 text-[11px] text-muted-foreground"><span>{item.status === "completed" ? mode === "upscale" ? `${item.outputScale || scale}× · ${item.outputWidth} × ${item.outputHeight}` : t("status_completed") : t(`status_${item.status}`)}</span></p>{item.requestId && <p className="notranslate mt-0.5 break-all text-[10px] text-muted-foreground" translate="no">ID: {item.requestId}</p>}</div><div className="flex shrink-0 gap-1">{mode === "background" && item.status === "completed" && <button type="button" onClick={() => setCutoutId(item.id)} aria-label={t("refine_cutout")} className="grid h-11 w-11 place-items-center rounded-xl bg-card text-foreground hover:bg-primary/10"><Brush className="h-4 w-4" /></button>}{item.status === "completed" && <button type="button" onClick={() => void download(item)} aria-label={t("download")} className="grid h-11 w-11 place-items-center rounded-xl bg-primary text-primary-foreground hover:bg-primary/90"><Download className="h-4 w-4" /></button>}{item.status === "failed" && <button type="button" onClick={() => void processBatch([item])} aria-label={t("retry")} className="grid h-11 w-11 place-items-center rounded-xl bg-card text-foreground"><RotateCcw className="h-4 w-4" /></button>}</div></div>
              {mode === "background" && item.status === "completed" && <div className="flex flex-wrap gap-1 border-t border-border px-3 py-2">{[["transparent", t("transparent")], ["#ffffff", t("white")], ["#000000", t("black")]].map(([value, label]) => <button key={value} type="button" onClick={() => update(item.id, { backgroundFill: value })} className={`rounded-lg border px-2 py-1 text-[10px] font-semibold ${(item.backgroundFill || fill) === value ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}><span>{label}</span></button>)}</div>}
            </div>)}
          </div>}
          {items.length > 0 && <p className="mt-4 text-center text-xs text-muted-foreground"><span>{t("completed_summary", { completed: completed.length, total: items.length })}</span></p>}
          {completed.length > 0 && !isPaidUser && (
            <div className="mt-4 flex flex-col items-start justify-between gap-3 rounded-2xl border border-[#a7f175]/35 bg-[#a7f175]/10 p-4 sm:flex-row sm:items-center">
              <div className="min-w-0">
                <p className="text-xs font-bold text-[#a7f175]">
                  <span>{t("upgrade_banner_title")}</span>
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  <span>{t("upgrade_banner_desc")}</span>{" "}
                  <span translate="no" className="notranslate font-bold text-foreground">$4.99</span>
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {onContinueInAi && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const suggestedPrompt =
                        mode === "background"
                          ? "Place the cutout subject onto a clean warm studio backdrop with natural contact shadows and soft rim lighting"
                          : mode === "watermark"
                            ? "Finish retouching the cleaned photo with balanced studio lighting, crisp natural texture, and neutral white balance"
                            : "Enhance fine details, micro-contrast, and studio lighting cleanly while preserving authentic skin and surface texture";
                      const latestCompleted = completed[completed.length - 1];
                      let handoffFile: File | undefined;
                      if (latestCompleted?.outputBlob) {
                        const rawType = latestCompleted.outputBlob.type || "image/png";
                        const safeType = TYPES.has(rawType) ? rawType : "image/png";
                        handoffFile = new File(
                          [latestCompleted.outputBlob],
                          `affinity-${mode}-result.png`,
                          { type: safeType },
                        );
                      }
                      trackAnalyticsEvent("BrowserToolContinueInAiClicked", {
                        tool: mode,
                        completed: completed.length,
                        hasImageHandoff: Boolean(handoffFile),
                      });
                      onContinueInAi(suggestedPrompt, handoffFile);
                    }}
                    className="min-h-10 rounded-xl border-[#a7f175]/40 bg-black/30 px-3.5 text-xs font-bold text-[#a7f175] hover:bg-[#a7f175]/15"
                  >
                    <Sparkles className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t("continue_in_ai")}</span>
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    trackAnalyticsEvent("BrowserToolUpgradeClicked", { tool: mode, completed: completed.length });
                    setShowPricingModal(true);
                  }}
                  className="min-h-10 shrink-0 rounded-xl bg-[#a7f175] px-4 text-xs font-black text-[#0c100b] hover:bg-[#95e262]"
                >
                  <span>{t("upgrade_banner_cta")}</span>
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
      {editing && <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={t("mark_watermark")}>
        <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-y-auto rounded-2xl border border-border bg-card p-4 text-foreground shadow-2xl sm:p-6">
          <div className="flex justify-between gap-3"><div><h3 className="font-bold"><span>{t("mark_watermark")}</span></h3><p className="mt-1 text-sm text-muted-foreground"><span>{t("brush_hint")}</span></p></div><button type="button" aria-label={t("close")} onClick={() => setEditingId("")} className="grid h-11 w-11 shrink-0 place-items-center"><X className="h-5 w-5" /></button></div>
          <div className="mt-4 flex max-h-[58dvh] justify-center overflow-auto rounded-xl bg-black p-2"><div className="relative inline-block max-w-full touch-none select-none overflow-hidden rounded-xl" onPointerDown={(event) => { drawingRef.current = true; strokeRef.current = crypto.randomUUID(); lastPointRef.current = null; event.currentTarget.setPointerCapture(event.pointerId); addMaskPoint(event); }} onPointerMove={(event) => { if (drawingRef.current) addMaskPoint(event); }} onPointerUp={(event) => { drawingRef.current = false; lastPointRef.current = null; event.currentTarget.releasePointerCapture(event.pointerId); }} onPointerCancel={() => { drawingRef.current = false; lastPointRef.current = null; }}>
            <img src={editing.previewUrl} alt={editing.file.name} draggable={false} className="block max-h-[54dvh] max-w-full object-contain" />
            <div className="pointer-events-none absolute inset-0">{editing.mask.map((point, index) => <span key={index} className="absolute aspect-square rounded-full bg-primary/60 ring-1 ring-white/50" style={{ left: `${point.x}%`, top: `${point.y}%`, width: `${point.size}%`, transform: "translate(-50%, -50%)" }} />)}</div>
          </div></div>
          <div className="mt-4 flex flex-col gap-3 rounded-xl border border-border bg-background/50 p-3 sm:flex-row sm:items-center"><label className="flex min-w-0 flex-1 items-center gap-3 text-xs font-bold"><span>{t("brush_size")}</span><input type="range" min="18" max="88" value={brushSize} onChange={(event) => setBrushSize(Number(event.target.value))} className="min-w-0 flex-1 accent-primary" /></label><div className="flex gap-2"><Button type="button" variant="outline" disabled={!editing.mask.length} onClick={() => update(editing.id, { mask: editing.mask.filter((point) => point.stroke !== editing.mask.at(-1)?.stroke) })}><Undo2 className="mr-1 h-4 w-4" /><span>{t("undo_mask")}</span></Button><Button type="button" variant="outline" disabled={!editing.mask.length} onClick={() => update(editing.id, { mask: [] })}><Trash2 className="mr-1 h-4 w-4" /><span>{t("clear_mask")}</span></Button></div></div>
          <Button type="button" disabled={!editing.mask.length} onClick={() => setEditingId("")} className="mt-3 h-11 bg-primary font-bold text-primary-foreground hover:bg-primary/90"><CheckCircle2 className="mr-2 h-4 w-4" /><span>{t("save_mask")}</span></Button>
        </div>
      </div>}
      {cutout?.outputUrl && <CutoutEditor sourceUrl={cutout.previewUrl} cutoutUrl={cutout.outputUrl} imageName={cutout.file.name} copy={{
        title: t("refine_cutout"), description: t("refine_description"), erase: t("erase"), restore: t("restore"),
        brushSize: t("brush_size"), undo: t("undo_mask"), reset: t("clear_mask"), cancel: t("close"),
        apply: t("apply"), loading: t("loading_model"), saveFailed: t("processing_failed"),
      }} onCancel={() => setCutoutId("")} onError={(message) => toast.error(message)} onApply={(blob) => {
        if (cutout.outputUrl) URL.revokeObjectURL(cutout.outputUrl);
        update(cutout.id, { outputBlob: blob, outputUrl: URL.createObjectURL(blob) });
        setCutoutId("");
      }} />}
    </div>
  );
}
