"use client";

import { Button } from "@/components/ui/button";
import { Eraser, Loader2, Paintbrush, RotateCcw, Undo2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

type Mode = "erase" | "restore";
type Point = { x: number; y: number };
type Stroke = { mode: Mode; points: Point[]; size: number };

export type CutoutEditorCopy = {
  title: string; description: string; erase: string; restore: string;
  brushSize: string; undo: string; reset: string; cancel: string;
  apply: string; loading: string; saveFailed: string;
};

type Props = {
  sourceUrl: string; cutoutUrl: string; imageName: string;
  copy: CutoutEditorCopy; onCancel: () => void;
  onApply: (blob: Blob) => void; onError: (message: string) => void;
};

async function getBlob(url: string) {
  if (url.startsWith("blob:") || url.startsWith("data:") || url.startsWith("/")) {
    const response = await fetch(url);
    if (!response.ok) throw new Error("image_load_failed");
    return response.blob();
  }
  const response = await fetch("/api/download-image", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imageUrl: url }),
  });
  if (!response.ok) throw new Error("image_load_failed");
  return response.blob();
}

function loadImage(blob: Blob) {
  return new Promise<{ image: HTMLImageElement; url: string }>((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const image = new window.Image();
    image.onload = () => resolve({ image, url });
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("image_decode_failed")); };
    image.src = url;
  });
}

function drawPath(context: CanvasRenderingContext2D, stroke: Stroke) {
  const first = stroke.points[0];
  if (!first) return;
  context.strokeStyle = "#fff"; context.fillStyle = "#fff";
  context.lineCap = "round"; context.lineJoin = "round"; context.lineWidth = stroke.size;
  if (stroke.points.length === 1) {
    context.beginPath(); context.arc(first.x, first.y, stroke.size / 2, 0, Math.PI * 2); context.fill();
    return;
  }
  context.beginPath(); context.moveTo(first.x, first.y);
  stroke.points.slice(1).forEach((point) => context.lineTo(point.x, point.y));
  context.stroke();
}

export default function CutoutEditor(props: Props) {
  const { sourceUrl, cutoutUrl, imageName, copy } = props;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const originalRef = useRef<HTMLCanvasElement | null>(null);
  const baseRef = useRef<HTMLCanvasElement | null>(null);
  const maskRef = useRef<HTMLCanvasElement | null>(null);
  const restoreRef = useRef<HTMLCanvasElement | null>(null);
  const activeRef = useRef<Stroke | null>(null);
  const cancelRef = useRef(props.onCancel); const errorRef = useRef(props.onError);
  const saveFailedRef = useRef(copy.saveFailed);
  cancelRef.current = props.onCancel; errorRef.current = props.onError; saveFailedRef.current = copy.saveFailed;
  const [mode, setMode] = useState<Mode>("erase");
  const [brushSize, setBrushSize] = useState(36);
  const [actions, setActions] = useState<Stroke[]>([]);
  const [loading, setLoading] = useState(true); const [saving, setSaving] = useState(false);

  const applyStroke = useCallback((stroke: Stroke) => {
    const canvas = canvasRef.current, original = originalRef.current;
    const mask = maskRef.current, restore = restoreRef.current;
    const context = canvas?.getContext("2d"), maskContext = mask?.getContext("2d"), restoreContext = restore?.getContext("2d");
    if (!canvas || !original || !mask || !restore || !context || !maskContext || !restoreContext) return;
    maskContext.clearRect(0, 0, mask.width, mask.height); drawPath(maskContext, stroke);
    if (stroke.mode === "erase") {
      context.save(); context.globalCompositeOperation = "destination-out"; context.drawImage(mask, 0, 0); context.restore(); return;
    }
    restoreContext.clearRect(0, 0, restore.width, restore.height);
    restoreContext.globalCompositeOperation = "source-over"; restoreContext.drawImage(original, 0, 0);
    restoreContext.globalCompositeOperation = "destination-in"; restoreContext.drawImage(mask, 0, 0);
    restoreContext.globalCompositeOperation = "source-over"; context.drawImage(restore, 0, 0);
  }, []);

  const redraw = useCallback((next: Stroke[]) => {
    const canvas = canvasRef.current, base = baseRef.current, context = canvas?.getContext("2d");
    if (!canvas || !base || !context) return;
    context.clearRect(0, 0, canvas.width, canvas.height); context.drawImage(base, 0, 0); next.forEach(applyStroke);
  }, [applyStroke]);

  useEffect(() => {
    let cancelled = false; const urls: string[] = [];
    void (async () => {
      try {
        const [sourceBlob, cutoutBlob] = await Promise.all([getBlob(sourceUrl), getBlob(cutoutUrl)]);
        const source = await loadImage(sourceBlob); urls.push(source.url);
        const cutout = await loadImage(cutoutBlob); urls.push(cutout.url);
        if (cancelled) { urls.splice(0).forEach(URL.revokeObjectURL); return; }
        const canvas = canvasRef.current, width = cutout.image.naturalWidth, height = cutout.image.naturalHeight;
        if (!canvas || !width || !height) throw new Error("invalid_image");
        const makeCanvas = () => { const element = document.createElement("canvas"); element.width = width; element.height = height; return element; };
        const original = makeCanvas(), base = makeCanvas();
        original.getContext("2d")?.drawImage(source.image, 0, 0, width, height);
        base.getContext("2d")?.drawImage(cutout.image, 0, 0, width, height);
        originalRef.current = original; baseRef.current = base; maskRef.current = makeCanvas(); restoreRef.current = makeCanvas();
        canvas.width = width; canvas.height = height; canvas.getContext("2d")?.drawImage(base, 0, 0);
      } catch (error) {
        console.error("[CutoutEditor] load failed", error); errorRef.current(saveFailedRef.current); cancelRef.current();
      } finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; urls.forEach(URL.revokeObjectURL); };
  }, [sourceUrl, cutoutUrl]);

  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape" && !saving) cancelRef.current(); };
    window.addEventListener("keydown", close); return () => window.removeEventListener("keydown", close);
  }, [saving]);

  const pointFor = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current; if (!canvas) return null; const box = canvas.getBoundingClientRect();
    return { x: (event.clientX - box.left) / box.width * canvas.width, y: (event.clientY - box.top) / box.height * canvas.height };
  };
  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current, point = pointFor(event); if (!canvas || !point || loading || saving) return;
    event.currentTarget.setPointerCapture(event.pointerId); const box = canvas.getBoundingClientRect();
    const stroke = { mode, points: [point], size: brushSize * canvas.width / Math.max(box.width, 1) };
    activeRef.current = stroke; applyStroke(stroke);
  };
  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const active = activeRef.current, point = pointFor(event); if (!active || !point) return;
    const previous = active.points[active.points.length - 1]; active.points.push(point); applyStroke({ ...active, points: [previous, point] });
  };
  const finish = () => { const active = activeRef.current; if (!active) return; activeRef.current = null; setActions((value) => [...value, active]); };
  const undo = () => setActions((value) => { const next = value.slice(0, -1); redraw(next); return next; });
  const reset = () => { activeRef.current = null; setActions([]); redraw([]); };
  const save = async () => {
    const canvas = canvasRef.current; if (!canvas || saving) return; setSaving(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("export_failed"); props.onApply(blob);
    } catch (error) { console.error("[CutoutEditor] save failed", error); props.onError(copy.saveFailed); }
    finally { setSaving(false); }
  };

  return <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={copy.title}>
    <div className="flex max-h-[96vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-2xl">
      <div className="flex items-start justify-between gap-3 border-b border-border px-4 py-3"><div className="min-w-0"><h2 className="truncate font-semibold text-foreground"><span>{copy.title}</span><span>: </span><span className="notranslate" translate="no">{imageName}</span></h2><p className="text-sm text-muted-foreground"><span>{copy.description}</span></p></div><Button variant="ghost" size="icon" onClick={props.onCancel} aria-label={copy.cancel}><X className="h-4 w-4" /></Button></div>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-background p-3 sm:p-5">
        {loading && <span className="flex items-center gap-2 text-white"><Loader2 className="h-4 w-4 animate-spin" /><span>{copy.loading}</span></span>}
        <canvas ref={canvasRef} onPointerDown={start} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} className={`max-h-[68vh] max-w-full touch-none rounded shadow-xl ${loading ? "hidden" : "block"}`} style={{ backgroundColor: "#fff", backgroundImage: "linear-gradient(45deg,#e2e8f0 25%,transparent 25%),linear-gradient(-45deg,#e2e8f0 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#e2e8f0 75%),linear-gradient(-45deg,transparent 75%,#e2e8f0 75%)", backgroundPosition: "0 0,0 8px,8px -8px,-8px 0", backgroundSize: "16px 16px", cursor: "crosshair" }} />
      </div>
      <div className="flex flex-col gap-3 border-t border-border p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2"><Button variant={mode === "erase" ? "default" : "outline"} onClick={() => setMode("erase")} className={mode === "erase" ? "bg-primary text-primary-foreground hover:bg-primary/90" : ""}><Eraser className="mr-2 h-4 w-4" /><span>{copy.erase}</span></Button><Button variant={mode === "restore" ? "default" : "outline"} onClick={() => setMode("restore")} className={mode === "restore" ? "bg-primary text-primary-foreground hover:bg-primary/90" : ""}><Paintbrush className="mr-2 h-4 w-4" /><span>{copy.restore}</span></Button><label className="flex items-center gap-2 text-sm"><span>{copy.brushSize}</span><input type="range" min="8" max="120" step="2" value={brushSize} onChange={(event) => setBrushSize(Number(event.target.value))} className="w-24 accent-primary" /></label><Button variant="ghost" size="sm" onClick={undo} disabled={!actions.length}><Undo2 className="mr-1.5 h-4 w-4" /><span>{copy.undo}</span></Button><Button variant="ghost" size="sm" onClick={reset} disabled={!actions.length}><RotateCcw className="mr-1.5 h-4 w-4" /><span>{copy.reset}</span></Button></div>
        <div className="flex gap-2"><Button variant="outline" onClick={props.onCancel} disabled={saving}><span>{copy.cancel}</span></Button><Button onClick={save} disabled={loading || saving} className="bg-primary text-primary-foreground hover:bg-primary/90">{saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}<span>{copy.apply}</span></Button></div>
      </div>
    </div>
  </div>;
}
