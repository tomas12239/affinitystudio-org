"use client";

import { Client } from "@gradio/client";
import {
  AudioLines,
  Download,
  Loader2,
  Music2,
  RefreshCw,
  Sparkles,
  Square,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAppContext } from "@/contexts/app";
import HuggingFaceQuotaConnection from "@/components/huggingface/hf-quota-connection";
import HuggingFaceFailureConnectionCta from "@/components/huggingface/hf-failure-connection-cta";
import HuggingFaceConnectShortcut from "@/components/huggingface/hf-connect-shortcut";
import { cn } from "@/lib/utils";

type MusicMode = "text-to-music" | "lyrics-to-song";
type MusicStyle =
  | "country"
  | "folk"
  | "rock"
  | "blues"
  | "classical"
  | "disco"
  | "funk"
  | "pop"
  | "jazz"
  | "electronic"
  | "hip-hop"
  | "r-and-b";
type VocalPreference = "random" | "male" | "female";
type MusicStatus = "connecting" | "queued" | "generating" | "cancelled";
type ActiveMusicJob = { cancel: () => Promise<void> };

interface LimitResponse {
  success: boolean;
  error?: "daily_limit_exceeded" | "limit_check_failed";
  remaining?: number;
}

const ACE_STEP_SPACE = "ACE-Step/ACE-Step";
const ACE_STEP_BASE_URL = "https://ace-step-ace-step.hf.space";
const ACE_STEP_ENDPOINT = "/__call__";
const ACTIVE_JOB_STORAGE_KEY = "affinitystudio:free-music-active-job";
const MAX_MODEL_ATTEMPTS = 1;
const MUSIC_GENERATION_TIMEOUT_MS = 4 * 60 * 1000;
const PROMPT_MAX_LENGTH = 500;
const LYRICS_MAX_LENGTH = 4_000;
const MUSIC_STYLE_OPTIONS: MusicStyle[] = [
  "country",
  "folk",
  "rock",
  "blues",
  "classical",
  "disco",
  "funk",
  "pop",
  "jazz",
  "electronic",
  "hip-hop",
  "r-and-b",
];
const VOCAL_OPTIONS: VocalPreference[] = ["random", "male", "female"];

const WAVEFORM_HEIGHTS = [
  22, 38, 54, 70, 46, 82, 62, 34, 76, 48, 88, 58, 30, 72, 44, 66, 36, 80,
];

class MusicGenerationTimeoutError extends Error {}

class MusicGenerationError extends Error {
  constructor(public code: string) {
    super(code);
  }
}

async function connectMusicClient() {
  return Client.connect(ACE_STEP_SPACE, {
    events: ["data", "status"],
    credentials: "same-origin",
  });
}

function normalizeLyrics(lyrics: string): string {
  const trimmed = lyrics.trim();
  if (/^\s*\[[^\]]+\]/m.test(trimmed)) return trimmed;
  return `[verse]\n${trimmed}`;
}

function normalizeSpaceFileUrl(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;

  if (trimmed.startsWith("/gradio_api/file=")) {
    return `${ACE_STEP_BASE_URL}${trimmed}`;
  }

  if (/\.(mp3|wav|m4a|ogg|flac)(\?.*)?$/i.test(trimmed)) {
    return `${ACE_STEP_BASE_URL}/gradio_api/file=${encodeURI(trimmed)}`;
  }

  return null;
}

function extractAudioUrl(value: unknown, depth = 0): string | null {
  if (depth > 6 || value == null) return null;

  if (typeof value === "string") {
    return normalizeSpaceFileUrl(value);
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const result = extractAudioUrl(item, depth + 1);
      if (result) return result;
    }
    return null;
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    for (const key of ["url", "data", "path", "audio", "name"]) {
      const result = extractAudioUrl(record[key], depth + 1);
      if (result) return result;
    }
  }

  return null;
}

function buildAceStepPayload({
  mode,
  prompt,
  lyrics,
  duration,
  musicStyle,
  vocalPreference,
}: {
  mode: MusicMode;
  prompt: string;
  lyrics: string;
  duration: number;
  musicStyle: MusicStyle;
  vocalPreference: VocalPreference;
}): Record<string, unknown> {
  const stylePrompt = musicStyle === "r-and-b" ? "R&B" : musicStyle;
  const modelPrompt =
    mode === "text-to-music"
      ? `${prompt.trim()}, ${stylePrompt}, instrumental music`
      : [
          stylePrompt,
          vocalPreference === "random"
            ? "expressive lead vocal"
            : `${vocalPreference} lead vocal`,
          "full song",
        ].join(", ");

  return {
    audio_duration: duration,
    prompt: modelPrompt,
    lyrics:
      mode === "text-to-music" ? "[instrumental]" : normalizeLyrics(lyrics),
    infer_step: 60,
    guidance_scale: 15,
    scheduler_type: "euler",
    cfg_type: "apg",
    omega_scale: 10,
    manual_seeds: null,
    guidance_interval: 0.5,
    guidance_interval_decay: 0,
    min_guidance_scale: 3,
    use_erg_tag: true,
    use_erg_lyric: mode === "lyrics-to-song",
    use_erg_diffusion: true,
    oss_steps: null,
    guidance_scale_text: 0,
    guidance_scale_lyric: 0,
    audio2audio_enable: false,
    ref_audio_strength: 0.5,
    ref_audio_input: null,
    lora_name_or_path: "none",
  };
}

async function requestMusicLimit(
  action: "check" | "consume"
): Promise<LimitResponse> {
  const response = await fetch("/api/free-music-limit/", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action }),
  });
  const result = (await response.json().catch(() => ({}))) as LimitResponse;

  if (response.status === 429) {
    throw new MusicGenerationError("daily_limit_exceeded");
  }
  if (!response.ok || !result.success) {
    throw new MusicGenerationError(result.error || "limit_check_failed");
  }

  return result;
}

function getFileExtension(url: string): string {
  const match = url.match(/\.(mp3|wav|m4a|ogg|flac)(?:\?|$)/i);
  return match?.[1]?.toLowerCase() || "wav";
}

export default function FreeMusicGenerator({ embedded = false }: { embedded?: boolean }) {
  const t = useTranslations("generator");
  const { setShowPricingModal } = useAppContext();
  const [mode, setMode] = useState<MusicMode>("text-to-music");
  const [prompt, setPrompt] = useState("");
  const [lyrics, setLyrics] = useState("");
  const [musicStyle, setMusicStyle] = useState<MusicStyle>("pop");
  const [vocalPreference, setVocalPreference] =
    useState<VocalPreference>("random");
  const [duration, setDuration] = useState(15);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [status, setStatus] = useState<MusicStatus | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [hfConnected, setHfConnected] = useState(false);
  const activeJobRef = useRef<ActiveMusicJob | null>(null);
  const cancelledRef = useRef(false);
  const errorResultRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (window.sessionStorage.getItem(ACTIVE_JOB_STORAGE_KEY) === "1") {
      window.sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
      setErrorCode("generation_interrupted");
    }

    return () => {
      cancelledRef.current = true;
      void activeJobRef.current?.cancel();
    };
  }, []);

  useEffect(() => {
    if (!errorCode || isGenerating) return;

    const frameId = window.requestAnimationFrame(() => {
      errorResultRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "nearest",
      });
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [errorCode, isGenerating]);

  const cancelActiveGeneration = async () => {
    cancelledRef.current = true;
    setStatus("cancelled");
    window.sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
    await activeJobRef.current?.cancel().catch(() => undefined);
  };

  const handleModeChange = (nextMode: MusicMode) => {
    if (nextMode === mode) return;
    if (activeJobRef.current) void cancelActiveGeneration();
    setMode(nextMode);
    setAudioUrl(null);
    setErrorCode(null);
  };

  const validate = (): string | null => {
    if (mode === "text-to-music" && !prompt.trim()) {
      return "prompt_required";
    }
    if (mode === "text-to-music" && prompt.trim().length > PROMPT_MAX_LENGTH) {
      return "prompt_too_long";
    }
    if (mode === "lyrics-to-song" && !lyrics.trim()) {
      return "lyrics_required";
    }
    if (lyrics.trim().length > LYRICS_MAX_LENGTH) return "lyrics_too_long";
    return null;
  };

  const generateMusic = async () => {
    const validationError = validate();
    if (validationError) {
      setErrorCode(validationError);
      toast.error(<span>{t(`errors.${validationError}`)}</span>);
      return;
    }

    setIsGenerating(true);
    setAudioUrl(null);
    setErrorCode(null);
    setStatus("connecting");
    cancelledRef.current = false;
    window.sessionStorage.setItem(ACTIVE_JOB_STORAGE_KEY, "1");

    try {
      await requestMusicLimit("check");

      let generatedAudioUrl: string | null = null;
      if (hfConnected) {
        const abortController = new AbortController();
        const connectedJob: ActiveMusicJob = {
          cancel: async () => abortController.abort(),
        };
        activeJobRef.current = connectedJob;

        try {
          const response = await fetch("/api/huggingface/free-music/generate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mode,
              prompt,
              lyrics,
              duration,
              musicStyle,
              vocalPreference,
            }),
            signal: abortController.signal,
          });
          if (!response.ok || !response.body) {
            const payload = (await response.json().catch(() => null)) as {
              error?: string;
            } | null;
            throw new MusicGenerationError(payload?.error || "generation_failed");
          }

          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          while (true) {
            const { value, done } = await reader.read();
            buffer += decoder.decode(value, { stream: !done });
            const lines = buffer.split("\n");
            buffer = lines.pop() || "";
            for (const line of lines) {
              if (!line.trim()) continue;
              const event = JSON.parse(line) as {
                type: "status" | "result" | "error";
                status?: "queued" | "generating";
                audioUrl?: string;
                error?: string;
              };
              if (event.type === "status" && event.status) setStatus(event.status);
              if (event.type === "result" && event.audioUrl) {
                generatedAudioUrl = event.audioUrl;
              }
              if (event.type === "error") {
                throw new MusicGenerationError(event.error || "generation_failed");
              }
            }
            if (done) break;
          }
        } finally {
          if (activeJobRef.current === connectedJob) activeJobRef.current = null;
        }
      } else {
        // One anonymous attempt avoids multiplying public ZeroGPU queue usage.
        const attempts = [ACE_STEP_SPACE].slice(0, MAX_MODEL_ATTEMPTS);
        for (const spaceId of attempts) {
          if (cancelledRef.current) return;

          const client = await connectMusicClient();
          if (spaceId !== ACE_STEP_SPACE) continue;

          const job = client.submit(
            ACE_STEP_ENDPOINT,
            buildAceStepPayload({
              mode,
              prompt,
              lyrics,
              duration,
              musicStyle,
              vocalPreference,
            })
          );
          activeJobRef.current = job;

          let timeoutId: ReturnType<typeof setTimeout> | undefined;
          try {
            const resultData = await Promise.race([
              (async () => {
                let latestData: unknown = null;
                for await (const event of job) {
                  if (event.type === "status") {
                    if (event.stage === "pending") setStatus("queued");
                    if (event.stage === "generating" || event.stage === "streaming") {
                      setStatus("generating");
                    }
                    if (event.stage === "error") {
                      const providerMessage =
                        typeof event.message === "string" ? event.message : "";
                      const code = /no gpu was available|higher priority/i.test(
                        providerMessage
                      )
                        ? "gpu_unavailable"
                        : "model_unavailable";
                      throw new MusicGenerationError(code);
                    }
                  }
                  if (event.type === "data") latestData = event.data;
                }
                return latestData;
              })(),
              new Promise<never>((_, reject) => {
                timeoutId = setTimeout(() => {
                  void job.cancel();
                  reject(new MusicGenerationTimeoutError("music_timeout"));
                }, MUSIC_GENERATION_TIMEOUT_MS);
              }),
            ]);

            generatedAudioUrl = extractAudioUrl(resultData);
            if (generatedAudioUrl) break;
          } finally {
            if (timeoutId) clearTimeout(timeoutId);
            if (activeJobRef.current === job) activeJobRef.current = null;
          }
        }
      }

      if (cancelledRef.current) return;
      if (!generatedAudioUrl) {
        throw new MusicGenerationError("audio_parse");
      }

      setAudioUrl(generatedAudioUrl);
      setStatus(null);
      toast.success(<span>{t("success")}</span>);

      // The free music allowance counts successful generations, not failed
      // public queue attempts. A concurrent final request can consume the last
      // slot; the already generated audio still remains visible to the visitor.
      await requestMusicLimit("consume").catch((error) => {
        console.warn("[free-music-limit-consume]", error);
      });
    } catch (error) {
      if (cancelledRef.current) return;

      let code = "generation_failed";
      if (error instanceof MusicGenerationTimeoutError) code = "timeout";
      if (error instanceof MusicGenerationError) code = error.code;
      if (error instanceof TypeError) code = "network";
      if (code === "hf_connection_expired") {
        setHfConnected(false);
        window.dispatchEvent(new Event("affinitystudio:hf-session-expired"));
      }

      console.warn("[free-music-generation]", { code });
      setErrorCode(code);
      setStatus(null);
      toast.error(<span>{t(`errors.${code}`)}</span>);
      if (code === "daily_limit_exceeded") setShowPricingModal(true);
    } finally {
      window.sessionStorage.removeItem(ACTIVE_JOB_STORAGE_KEY);
      activeJobRef.current = null;
      setIsGenerating(false);
    }
  };

  const downloadMusic = async () => {
    if (!audioUrl) return;
    setIsDownloading(true);

    try {
      const response = await fetch(audioUrl);
      if (!response.ok) throw new Error("download_failed");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `affinitystudio-free-music-${Date.now()}.${getFileExtension(audioUrl)}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      const link = document.createElement("a");
      link.href = audioUrl;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.click();
      toast.info(<span>{t("download_fallback")}</span>);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div
      className={cn(
        "mx-auto w-full",
        embedded ? "max-w-[1680px]" : "my-8 max-w-5xl",
      )}
    >
      <div className="relative overflow-hidden rounded-2xl border border-emerald-300/15 bg-[#07110d] shadow-[0_28px_80px_rgba(0,0,0,0.42)]">
        <div className="h-1 w-full bg-gradient-to-r from-emerald-400 via-teal-300 to-lime-300" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_92%_0%,rgba(52,211,153,0.13),transparent_34%),radial-gradient(circle_at_8%_90%,rgba(16,185,129,0.08),transparent_30%)]" />

        <div className="relative p-4 sm:p-6 md:p-8">
          <div className="mx-auto max-w-4xl">
            <div className="mb-6">
              <HuggingFaceQuotaConnection
                id="free-music-hf-connection"
                analyticsSurface="free_music"
                onConnectionChange={setHfConnected}
              />
            </div>

            <div
              role="tablist"
              aria-label={t("mode_label")}
              className="grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-black/30 p-1"
            >
              {(
                ["text-to-music", "lyrics-to-song"] as MusicMode[]
              ).map((item) => (
                <button
                  key={item}
                  type="button"
                  role="tab"
                  aria-selected={mode === item}
                  onClick={() => handleModeChange(item)}
                  className={cn(
                    "flex min-h-12 items-center justify-center gap-2 rounded-lg px-2 py-2 text-sm font-extrabold leading-tight transition-colors sm:px-3",
                    mode === item
                      ? "bg-emerald-400 text-emerald-950 shadow-[0_8px_24px_rgba(52,211,153,0.18)]"
                      : "text-slate-400 hover:bg-white/5 hover:text-white"
                  )}
                >
                  {item === "text-to-music" ? (
                    <AudioLines className="size-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <Music2 className="size-4 shrink-0" aria-hidden="true" />
                  )}
                  <span className="min-w-0 text-balance">
                    {item === "text-to-music"
                      ? t("tabs.instrumental")
                      : t("tabs.lyrics")}
                  </span>
                </button>
              ))}
            </div>

            {mode === "text-to-music" ? (
              <div className="mt-6">
                <div className="mb-2 flex items-end justify-between gap-3">
                  <label
                    htmlFor="free-music-prompt"
                    className="text-xs font-black uppercase tracking-[0.16em] text-emerald-200/75"
                  >
                    <span>{t("prompt_label")}</span>
                  </label>
                  <span className="text-xs tabular-nums text-slate-500">
                    {prompt.length}/{PROMPT_MAX_LENGTH}
                  </span>
                </div>
                <Textarea
                  id="free-music-prompt"
                  value={prompt}
                  onChange={(event) => {
                    setPrompt(event.target.value);
                    setErrorCode(null);
                  }}
                  placeholder={t("prompt_placeholder")}
                  maxLength={PROMPT_MAX_LENGTH}
                  disabled={isGenerating}
                  className="min-h-32 resize-y rounded-2xl border-white/10 bg-black/35 px-4 py-4 text-base text-white shadow-inner shadow-black/30 placeholder:text-slate-600 focus-visible:ring-emerald-400/70"
                />
              </div>
            ) : null}

            {mode === "lyrics-to-song" ? (
              <div className="mt-6">
                <div className="mb-2 flex items-end justify-between gap-3">
                  <label
                    htmlFor="free-music-lyrics"
                    className="text-xs font-black uppercase tracking-[0.16em] text-emerald-200/75"
                  >
                    <span>{t("lyrics_label")}</span>
                  </label>
                  <span className="text-xs tabular-nums text-slate-500">
                    {lyrics.length}/{LYRICS_MAX_LENGTH}
                  </span>
                </div>
                <Textarea
                  id="free-music-lyrics"
                  value={lyrics}
                  onChange={(event) => {
                    setLyrics(event.target.value);
                    setErrorCode(null);
                  }}
                  placeholder={t("lyrics_placeholder")}
                  maxLength={LYRICS_MAX_LENGTH}
                  disabled={isGenerating}
                  className="min-h-44 resize-y rounded-2xl border-white/10 bg-black/35 px-4 py-4 text-base text-white shadow-inner shadow-black/30 placeholder:text-slate-600 focus-visible:ring-emerald-400/70"
                />
                <p className="mt-2 text-xs leading-5 text-slate-500">
                  <span>{t("lyrics_notice")}</span>
                </p>
              </div>
            ) : null}

            <fieldset className="mt-6">
              <legend className="mb-3 text-xs font-black uppercase tracking-[0.16em] text-emerald-200/75">
                <span>{t("music_style_label")}</span>
              </legend>
              <div role="radiogroup" className="flex flex-wrap gap-2.5">
                {MUSIC_STYLE_OPTIONS.map((style) => (
                  <button
                    key={style}
                    type="button"
                    role="radio"
                    aria-checked={musicStyle === style}
                    disabled={isGenerating}
                    onClick={() => setMusicStyle(style)}
                    className={cn(
                      "min-h-10 rounded-full border px-4 py-2 text-sm font-bold transition-colors disabled:opacity-50",
                      musicStyle === style
                        ? "border-emerald-300/70 bg-emerald-400 text-emerald-950 shadow-[0_8px_22px_rgba(52,211,153,0.16)]"
                        : "border-white/10 bg-white/[0.035] text-slate-400 hover:border-emerald-300/30 hover:bg-emerald-300/10 hover:text-white"
                    )}
                  >
                    <span>{t(`styles.${style}`)}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            {mode === "lyrics-to-song" ? (
              <fieldset className="mt-6">
                <legend className="mb-3 text-xs font-black uppercase tracking-[0.16em] text-emerald-200/75">
                  <span>{t("vocal_label")}</span>
                </legend>
                <div role="radiogroup" className="flex flex-wrap gap-2.5">
                  {VOCAL_OPTIONS.map((vocal) => (
                    <button
                      key={vocal}
                      type="button"
                      role="radio"
                      aria-checked={vocalPreference === vocal}
                      disabled={isGenerating}
                      onClick={() => setVocalPreference(vocal)}
                      className={cn(
                        "min-h-10 rounded-full border px-5 py-2 text-sm font-bold transition-colors disabled:opacity-50",
                        vocalPreference === vocal
                          ? "border-emerald-300/70 bg-emerald-400 text-emerald-950 shadow-[0_8px_22px_rgba(52,211,153,0.16)]"
                          : "border-white/10 bg-white/[0.035] text-slate-400 hover:border-emerald-300/30 hover:bg-emerald-300/10 hover:text-white"
                      )}
                    >
                      <span>{t(`vocals.${vocal}`)}</span>
                    </button>
                  ))}
                </div>
              </fieldset>
            ) : null}

            <div className="mt-6 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <div className="mb-2 text-xs font-black uppercase tracking-[0.16em] text-emerald-200/75">
                  <span>{t("duration_label")}</span>
                </div>
                <div className="flex gap-2">
                  {[15, 30].map((seconds) => (
                    <button
                      key={seconds}
                      type="button"
                      disabled={isGenerating}
                      onClick={() => setDuration(seconds)}
                      className={cn(
                        "min-h-11 min-w-24 rounded-xl border px-4 py-2 text-sm font-extrabold transition-colors disabled:opacity-50",
                        duration === seconds
                          ? "border-emerald-300/70 bg-emerald-400/15 text-emerald-200"
                          : "border-white/10 bg-black/25 text-slate-400 hover:border-white/20 hover:text-white"
                      )}
                    >
                      <span>{t("duration_seconds", { seconds })}</span>
                    </button>
                  ))}
                </div>
              </div>

              {isGenerating ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void cancelActiveGeneration()}
                  className="h-12 w-full border-white/15 bg-black/25 px-7 font-black text-white hover:bg-white/10 hover:text-white sm:w-auto"
                >
                  <Square className="size-4" aria-hidden="true" />
                  <span>{t("cancel")}</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={() => void generateMusic()}
                  className="h-12 w-full bg-gradient-to-r from-emerald-400 to-teal-300 px-8 font-black text-emerald-950 shadow-[0_14px_34px_rgba(52,211,153,0.2)] hover:from-emerald-300 hover:to-teal-200 sm:w-auto"
                >
                  <Sparkles className="size-4" aria-hidden="true" />
                  <span>{t("generate")}</span>
                </Button>
              )}
            </div>

            <div className="mt-4 flex items-center gap-2 text-xs font-semibold text-slate-500">
              <Sparkles className="size-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
              <span>{t("daily_limit")}</span>
            </div>
          </div>
        </div>
      </div>

      {isGenerating ? (
        <div
          aria-live="polite"
          className="relative mt-4 overflow-hidden rounded-2xl border border-emerald-300/15 bg-[#09110e] px-5 py-10 text-center shadow-[0_24px_70px_rgba(0,0,0,0.34)] sm:px-8"
        >
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(52,211,153,0.13),transparent_45%)]" />
          <div className="relative mx-auto max-w-2xl">
            <Loader2 className="mx-auto size-10 animate-spin text-emerald-300" aria-hidden="true" />
            <h2 className="mt-5 text-xl font-black text-white">
              <span>{t("result_loading_title")}</span>
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-400">
              <span>
                {status ? t(`status.${status}`) : t("notice")}
              </span>
            </p>
            {hfConnected ? (
              <p className="mt-3 text-xs font-bold text-emerald-300/80">
                <span>{t("hf.loading_connected")}</span>
              </p>
            ) : (
              <HuggingFaceConnectShortcut
                connected={false}
                connectionId="free-music-hf-connection"
                connectLabel={t("hf.connect_button")}
                connectedLabel={t("hf.connected_button")}
                testId="hf-loading-connect-button"
                className="mx-auto mt-3"
              />
            )}
          </div>
        </div>
      ) : null}

      {errorCode && !isGenerating ? (
        <div
          ref={errorResultRef}
          role="alert"
          aria-live="assertive"
          className="relative mt-4 overflow-hidden rounded-2xl border border-rose-300/25 bg-[#160c0f] p-5 shadow-[0_24px_70px_rgba(0,0,0,0.38)] sm:p-7"
        >
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_10%_0%,rgba(251,113,133,0.13),transparent_42%)]" />
          <div className="relative">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-black text-white sm:text-xl">
                  <span>{t("failure_title")}</span>
                </h2>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-rose-100/80">
                  <span>{t(`errors.${errorCode}`)}</span>
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => void generateMusic()}
                className="min-h-11 w-full shrink-0 border-rose-200/20 bg-white/[0.05] px-5 font-black text-white hover:bg-rose-100/10 hover:text-white sm:w-auto"
              >
                <RefreshCw className="size-4" aria-hidden="true" />
                <span>{t("retry")}</span>
              </Button>
            </div>
            <HuggingFaceFailureConnectionCta
              connected={hfConnected}
              connectionId="free-music-hf-connection"
              summary={t(
                hfConnected
                  ? "hf.connected_summary"
                  : "hf.failure_connect_prompt",
              )}
              connectLabel={t("hf.connect_button")}
              connectedLabel={t("hf.connected_button")}
            />
          </div>
        </div>
      ) : null}

      {audioUrl && !isGenerating ? (
        <div className="relative mt-4 overflow-hidden rounded-2xl border border-emerald-300/15 bg-[#09110e] p-5 shadow-[0_24px_70px_rgba(0,0,0,0.34)] sm:p-7">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_90%_0%,rgba(52,211,153,0.13),transparent_35%)]" />
          <div className="relative grid gap-6 md:grid-cols-[minmax(0,0.7fr)_minmax(0,1.3fr)] md:items-center">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300/15 bg-emerald-400/10 px-3 py-1 text-xs font-black uppercase tracking-[0.14em] text-emerald-200">
                <Music2 className="size-3.5" aria-hidden="true" />
                <span>{t("preview_badge")}</span>
              </div>
              <h2 className="mt-4 text-2xl font-black tracking-tight text-white">
                <span>{t("result_title")}</span>
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                <span>{t("result_description")}</span>
              </p>
            </div>

            <div>
              <div
                aria-hidden="true"
                className="flex h-20 items-center justify-center gap-1.5 overflow-hidden rounded-xl border border-white/5 bg-black/25 px-4"
              >
                {WAVEFORM_HEIGHTS.map((height, index) => (
                  <span
                    key={`${height}-${index}`}
                    className="w-1.5 rounded-full bg-gradient-to-t from-emerald-500 to-lime-200/90"
                    style={{ height: `${height}%` }}
                  />
                ))}
              </div>
              <audio
                controls
                preload="metadata"
                src={audioUrl}
                className="mt-4 h-11 w-full"
              >
                <span>{t("audio_unsupported")}</span>
              </audio>
              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:justify-end">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setAudioUrl(null);
                    setErrorCode(null);
                  }}
                  className="min-h-11 border-white/10 bg-white/[0.04] px-5 font-black text-white hover:bg-white/10 hover:text-white"
                >
                  <RefreshCw className="size-4" aria-hidden="true" />
                  <span>{t("new_music")}</span>
                </Button>
                <Button
                  type="button"
                  onClick={() => void downloadMusic()}
                  disabled={isDownloading}
                  className="min-h-11 bg-white px-5 font-black text-emerald-950 hover:bg-emerald-50"
                >
                  {isDownloading ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Download className="size-4" aria-hidden="true" />
                  )}
                  <span>{t("download")}</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
