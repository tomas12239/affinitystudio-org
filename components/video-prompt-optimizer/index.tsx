"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, Loader2, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  analyzeVideoPrompt,
  type VideoPromptAnalysis,
  type VideoPromptGenerationType,
  type VideoPromptOptimizationMode,
  type VideoPromptStructure,
} from "@/lib/video-prompt-optimizer";

type Translate = (key: string) => string;
type OptimizerSource = "inline" | "preflight" | "review";
type AnalyticsValue = string | number | boolean | undefined;

type PromptOptimizationResult = {
  mode: VideoPromptOptimizationMode;
  optimizedPrompt: string;
  originalPrompt: string;
  structure: VideoPromptStructure;
  adjustments: string[];
  warnings: string[];
};

type OptimizerOptions = {
  prompt: string;
  onApplyPrompt: (prompt: string) => void;
  modelType: string;
  modelId: string;
  durationSeconds: number;
  generationType: VideoPromptGenerationType;
  hasReferenceImages: boolean;
  firstAndLastFrames: boolean;
  audioEnabled: boolean;
  isAuthenticated: boolean;
  isEligible: boolean;
  userType: "free" | "paid";
  disabled?: boolean;
  onLoginRequired: () => void;
  t: Translate;
};

function emitOptimizerEvent(
  name: string,
  properties: Record<string, AnalyticsValue>,
) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("video_prompt_optimizer_analytics", {
    detail: { name, properties },
  }));
}

function optimizerFingerprint(options: OptimizerOptions, prompt: string) {
  return [
    options.modelType,
    options.modelId,
    options.durationSeconds,
    options.generationType,
    prompt.trim(),
  ].join("|");
}

export function useVideoPromptOptimizer(options: OptimizerOptions) {
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [showPreflight, setShowPreflight] = useState(false);
  const [showReview, setShowReview] = useState(false);
  const [result, setResult] = useState<PromptOptimizationResult | null>(null);
  const [optimizedFingerprint, setOptimizedFingerprint] = useState<string | null>(null);
  const [bypassedFingerprint, setBypassedFingerprint] = useState<string | null>(null);
  const pendingGenerationRef = useRef<(() => void) | null>(null);
  const lastHintSignatureRef = useRef<string | null>(null);

  const analysis = useMemo<VideoPromptAnalysis | null>(() => {
    if (!options.isEligible) return null;
    if (!options.prompt.trim()) return null;
    return analyzeVideoPrompt({
      prompt: options.prompt,
      modelType: options.modelType,
      modelId: options.modelId,
      durationSeconds: options.durationSeconds,
      generationType: options.generationType,
      hasReferenceImages: options.hasReferenceImages,
      firstAndLastFrames: options.firstAndLastFrames,
      audioEnabled: options.audioEnabled,
    });
  }, [
    options.audioEnabled,
    options.durationSeconds,
    options.firstAndLastFrames,
    options.generationType,
    options.hasReferenceImages,
    options.isEligible,
    options.modelId,
    options.modelType,
    options.prompt,
  ]);

  const fingerprint = optimizerFingerprint(options, options.prompt);
  const currentPromptWasOptimized = optimizedFingerprint === fingerprint;
  const hintType = !analysis
    ? null
    : analysis.mode === "condense"
      ? "condense"
      : analysis.mode === "expand"
        ? "expand"
        : null;
  const properties = {
    modelId: options.modelId,
    modelType: options.modelType,
    durationSeconds: options.durationSeconds,
    generationType: options.generationType,
    promptMode: analysis?.mode || "unknown",
    characterCount: analysis?.characterCount || options.prompt.trim().length,
    sceneCount: analysis?.sceneMarkerCount || 0,
    maxShots: analysis?.maxShots || 0,
    isAuthenticated: options.isAuthenticated,
    userType: options.userType,
  };

  useEffect(() => {
    if (options.isEligible) return;
    setShowPreflight(false);
    setShowReview(false);
    setResult(null);
    pendingGenerationRef.current = null;
  }, [options.isEligible]);

  useEffect(() => {
    if (!hintType || currentPromptWasOptimized) {
      lastHintSignatureRef.current = null;
      return;
    }
    const signature = [
      options.modelType,
      options.durationSeconds,
      options.generationType,
      hintType,
    ].join("|");
    if (lastHintSignatureRef.current === signature) return;
    lastHintSignatureRef.current = signature;
    emitOptimizerEvent("prompt_optimizer_hint_viewed", {
      ...properties,
      hintType,
    });
  }, [currentPromptWasOptimized, hintType, options.durationSeconds, options.generationType, options.modelType]);

  const optimize = async (source: Exclude<OptimizerSource, "review">) => {
    const originalPrompt = options.prompt.trim();
    if (!options.isEligible || !originalPrompt || isOptimizing) return;
    emitOptimizerEvent("prompt_optimizer_clicked", { ...properties, source });
    if (!options.isAuthenticated) {
      options.onLoginRequired();
      return;
    }

    setIsOptimizing(true);
    try {
      const response = await fetch("/api/optimize-video-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: originalPrompt,
          modelType: options.modelType,
          modelId: options.modelId,
          durationSeconds: options.durationSeconds,
          generationType: options.generationType,
          hasReferenceImages: options.hasReferenceImages,
          firstAndLastFrames: options.firstAndLastFrames,
          audioEnabled: options.audioEnabled,
        }),
      });
      const payload = await response.json();
      if (!response.ok || !payload?.success || !payload?.data?.optimizedPrompt) {
        throw new Error(typeof payload?.error === "string" ? payload.error : "prompt_optimizer_failed");
      }
      setResult(payload.data as PromptOptimizationResult);
      setShowReview(true);
      emitOptimizerEvent("prompt_optimizer_succeeded", {
        ...properties,
        source,
        optimizedCharacterCount: payload.data.optimizedPrompt.length,
        resultMode: payload.data.mode,
      });
    } catch (error) {
      const errorCode = error instanceof Error ? error.message : "prompt_optimizer_failed";
      emitOptimizerEvent("prompt_optimizer_failed", { ...properties, source, errorCode });
      toast.error(
        <span>{options.t(errorCode === "prompt_optimizer_timeout" ? "prompt_optimizer_timeout" : "prompt_optimizer_failed")}</span>,
      );
    } finally {
      setIsOptimizing(false);
    }
  };

  const requestGeneration = (startGeneration: () => void) => {
    if (!options.isEligible) {
      startGeneration();
      return;
    }
    const shouldBlock =
      analysis?.mode === "condense" &&
      !currentPromptWasOptimized &&
      bypassedFingerprint !== fingerprint;
    if (!shouldBlock) {
      startGeneration();
      return;
    }
    pendingGenerationRef.current = startGeneration;
    emitOptimizerEvent("prompt_optimizer_preflight_viewed", {
      ...properties,
      source: "preflight",
    });
    setShowPreflight(true);
  };

  const generateOriginal = () => {
    setBypassedFingerprint(fingerprint);
    setShowPreflight(false);
    emitOptimizerEvent("prompt_optimizer_original_generated", {
      ...properties,
      source: "preflight",
    });
    const callback = pendingGenerationRef.current;
    pendingGenerationRef.current = null;
    callback?.();
  };

  const applyOptimized = () => {
    if (!result) return;
    options.onApplyPrompt(result.optimizedPrompt);
    setOptimizedFingerprint(optimizerFingerprint(options, result.optimizedPrompt));
    setShowReview(false);
    emitOptimizerEvent("prompt_optimizer_result_applied", {
      ...properties,
      source: "review",
      optimizedCharacterCount: result.optimizedPrompt.length,
      resultMode: result.mode,
    });
    toast.success(<span>{options.t("prompt_optimizer_applied")}</span>);
  };

  const dismissReview = (dismissMethod: "close" | "keep_original") => {
    setShowReview(false);
    emitOptimizerEvent("prompt_optimizer_result_dismissed", {
      ...properties,
      source: "review",
      dismissMethod,
    });
  };

  return {
    ...options,
    analysis,
    hintType,
    currentPromptWasOptimized,
    isOptimizing,
    showPreflight,
    setShowPreflight,
    showReview,
    result,
    optimize,
    requestGeneration,
    generateOriginal,
    applyOptimized,
    dismissReview,
  };
}

export type VideoPromptOptimizerController = ReturnType<typeof useVideoPromptOptimizer>;

export function VideoPromptOptimizerInline({
  controller,
}: {
  controller: VideoPromptOptimizerController;
}) {
  if (!controller.isEligible) return null;
  if (!controller.prompt.trim()) {
    return (
      <div className="mt-2 flex justify-end">
        <Button type="button" size="sm" variant="outline" disabled className="h-10 rounded-full border-white/10 bg-white/[0.04] px-3 text-slate-500">
          <Sparkles className="mr-2 h-4 w-4" />
          <span>{controller.t("prompt_optimizer_button")}</span>
        </Button>
      </div>
    );
  }

  return (
    <div className="mt-2 space-y-2">
      <div className="flex justify-end">
        <Button
          data-testid="prompt-optimizer-button"
          type="button"
          size="sm"
          variant="outline"
          disabled={controller.disabled || controller.isOptimizing}
          onClick={() => void controller.optimize("inline")}
          className="min-h-11 rounded-full border-emerald-400/30 bg-emerald-400/10 px-4 font-bold text-emerald-200 hover:bg-emerald-400/15 hover:text-emerald-100"
        >
          {controller.isOptimizing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
          <span>{controller.t("prompt_optimizer_button")}</span>
        </Button>
      </div>
      {controller.hintType && !controller.currentPromptWasOptimized && (
        <div data-testid="prompt-optimizer-hint" className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-5 ${controller.hintType === "condense" ? "border-amber-300/35 bg-amber-400/10 text-amber-100" : controller.hintType === "multiscene" ? "border-amber-300/25 bg-amber-400/[0.07] text-amber-100" : "border-emerald-400/20 bg-emerald-400/[0.07] text-emerald-100"}`}>
          {controller.hintType === "condense" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />}
          <span>{controller.t(`prompt_optimizer_hint_${controller.hintType}`)}</span>
        </div>
      )}
    </div>
  );
}

export function VideoPromptOptimizerDialogs({
  controller,
  direction = "ltr",
}: {
  controller: VideoPromptOptimizerController;
  direction?: "ltr" | "rtl";
}) {
  if (!controller.isEligible) return null;
  return (
    <>
      <Dialog open={controller.showPreflight} onOpenChange={controller.setShowPreflight}>
        <DialogContent
          data-testid="prompt-optimizer-preflight"
          dir={direction}
          overlayClassName="z-[10000]"
          className="bottom-0 top-auto z-[10001] max-h-[calc(100svh-12px)] w-full max-w-none translate-y-0 overflow-y-auto rounded-b-none rounded-t-3xl border-emerald-400/20 bg-[#101713] p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-white shadow-2xl sm:bottom-auto sm:top-[50%] sm:w-[calc(100vw-24px)] sm:max-w-[480px] sm:translate-y-[-50%] sm:rounded-3xl sm:p-7"
        >
          <DialogHeader>
            <span className="mb-2 grid h-12 w-12 place-items-center rounded-2xl bg-amber-400/15 text-amber-300"><AlertTriangle className="h-6 w-6" /></span>
            <DialogTitle className="text-start text-xl font-black sm:text-2xl"><span>{controller.t("prompt_preflight_title")}</span></DialogTitle>
            <DialogDescription className="text-start text-sm leading-6 text-slate-300"><span>{controller.t("prompt_preflight_description")}</span></DialogDescription>
          </DialogHeader>
          <div className="mt-2 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={controller.generateOriginal} className="min-h-11 w-full rounded-xl border-white/15 bg-white/[0.04] font-bold text-slate-100 hover:bg-white/10 hover:text-white sm:w-auto"><span>{controller.t("prompt_preflight_generate_original")}</span></Button>
            <Button type="button" onClick={() => { controller.setShowPreflight(false); void controller.optimize("preflight"); }} className="min-h-11 w-full rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 font-black text-white hover:from-emerald-600 hover:to-teal-600 sm:w-auto"><Sparkles className="mr-2 h-4 w-4" /><span>{controller.t("prompt_optimizer_button")}</span></Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={controller.showReview} onOpenChange={(open) => { if (!open && controller.showReview) controller.dismissReview("close"); }}>
        <DialogContent data-testid="prompt-optimizer-review" dir={direction} overlayClassName="z-[10000]" className="z-[10001] flex w-[calc(100vw-16px)] max-w-[760px] max-h-[calc(100svh-16px)] flex-col gap-0 overflow-hidden rounded-3xl border-emerald-400/20 bg-[#101713] p-0 text-white shadow-2xl [overflow-wrap:anywhere] sm:w-[calc(100vw-24px)] sm:max-h-[calc(100svh-24px)]">
          <DialogHeader className="shrink-0 border-b border-white/10 px-4 py-4 sm:px-7 sm:py-6">
            <div className="flex min-w-0 items-start gap-3 pe-8 sm:items-center">
              <span className="notranslate grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-emerald-400/15 text-emerald-300" translate="no"><Sparkles className="h-5 w-5" /></span>
              <div className="min-w-0 text-start">
                <DialogTitle className="text-xl font-black sm:text-2xl"><span>{controller.t("prompt_optimizer_title")}</span></DialogTitle>
                <DialogDescription className="mt-1 text-sm leading-6"><span>{controller.t(`prompt_optimizer_${controller.result?.mode || "polish"}`)}</span></DialogDescription>
              </div>
            </div>
          </DialogHeader>
          {controller.result && (
            <div className="flex min-h-0 flex-1 flex-col" data-clarity-mask="true">
              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden px-4 py-4 overscroll-contain sm:px-7 sm:py-5">
                <div className="grid gap-3 md:grid-cols-2">
                  {[["original", controller.result.originalPrompt], ["recommended", controller.result.optimizedPrompt]].map(([label, text]) => (
                    <div key={label} className={`rounded-2xl border p-4 ${label === "recommended" ? "border-emerald-400/25 bg-emerald-400/[0.08]" : "border-white/10 bg-white/[0.04]"}`}>
                      <div className="mb-2 flex items-center justify-between gap-2 text-xs"><b className="uppercase tracking-[0.14em]"><span>{controller.t(`prompt_optimizer_${label}`)}</span></b><span><span className="notranslate" translate="no">{text.length}</span> <span>{controller.t("prompt_optimizer_characters")}</span></span></div>
                      <p className="whitespace-pre-wrap text-sm leading-6"><span className="notranslate" translate="no" suppressHydrationWarning>{text}</span></p>
                    </div>
                  ))}
                </div>
                {!!controller.result.adjustments.length && <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4"><b className="text-sm text-emerald-900"><span>{controller.t("prompt_optimizer_changes")}</span></b><ul className="mt-2 space-y-2 text-sm text-emerald-950">{controller.result.adjustments.map((item, index) => <li key={`${item}-${index}`} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /><span>{item}</span></li>)}</ul></div>}
                {!!controller.result.warnings.length && <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4"><b className="text-sm text-amber-900"><span>{controller.t("prompt_optimizer_warnings")}</span></b><ul className="mt-2 space-y-2 text-sm text-amber-950">{controller.result.warnings.map((item, index) => <li key={`${item}-${index}`} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /><span>{item}</span></li>)}</ul></div>}
              </div>
              <div className="flex shrink-0 flex-col-reverse gap-3 border-t border-white/10 bg-[#101713]/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 shadow-[0_-12px_28px_rgba(0,0,0,0.28)] backdrop-blur sm:flex-row sm:justify-end sm:px-7 sm:pb-5 sm:pt-4">
                <Button type="button" variant="outline" onClick={() => controller.dismissReview("keep_original")} className="min-h-11 w-full whitespace-normal rounded-xl border-white/15 bg-white/[0.04] px-5 font-bold text-slate-100 hover:bg-white/10 hover:text-white sm:w-auto"><span>{controller.t("prompt_optimizer_keep_original")}</span></Button>
                <Button type="button" onClick={controller.applyOptimized} className="min-h-11 w-full whitespace-normal rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 px-5 font-black text-white hover:from-emerald-600 hover:to-teal-600 sm:w-auto"><Check className="mr-2 h-4 w-4" /><span>{controller.t("prompt_optimizer_use")}</span></Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
