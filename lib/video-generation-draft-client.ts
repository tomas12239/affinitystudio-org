"use client";

import type { VideoMode } from "@/lib/video-model-config";

const DRAFT_PREFIX = "affinitystudio:video-generation-draft:v1:";
const DRAFT_TTL_MS = 2 * 60 * 60 * 1000;

export type VideoGenerationDraft = {
  mode: VideoMode;
  prompt: string;
  modelId: string;
  aspectRatio: string;
  resolution: string;
  duration: string;
  generateAudio: boolean;
  fixedLens: boolean;
  remoteImageUrls: (string | null)[];
  remoteAudioUrl: string | null;
  audioName: string | null;
};

type StoredVideoGenerationDraft = VideoGenerationDraft & {
  version: 1;
  savedAt: number;
};

function isHttpUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (value.startsWith("https://") || value.startsWith("http://"))
  );
}

function draftKey(pathname: string) {
  return `${DRAFT_PREFIX}${pathname || "/"}`;
}

export function saveVideoGenerationDraft(
  pathname: string,
  draft: VideoGenerationDraft,
) {
  if (typeof window === "undefined") return;
  try {
    const stored: StoredVideoGenerationDraft = {
      ...draft,
      prompt: draft.prompt.slice(0, 10_000),
      remoteImageUrls: draft.remoteImageUrls.map((url) =>
        isHttpUrl(url) ? url : null,
      ),
      remoteAudioUrl: isHttpUrl(draft.remoteAudioUrl)
        ? draft.remoteAudioUrl
        : null,
      version: 1,
      savedAt: Date.now(),
    };
    window.sessionStorage.setItem(draftKey(pathname), JSON.stringify(stored));
  } catch {
    // Draft persistence is best effort and must never block generation.
  }
}

export function loadVideoGenerationDraft(
  pathname: string,
): VideoGenerationDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(draftKey(pathname));
    if (!raw) return null;
    const stored = JSON.parse(raw) as Partial<StoredVideoGenerationDraft>;
    if (
      stored.version !== 1 ||
      !Number.isFinite(stored.savedAt) ||
      Date.now() - Number(stored.savedAt) >= DRAFT_TTL_MS
    ) {
      window.sessionStorage.removeItem(draftKey(pathname));
      return null;
    }

    return {
      mode:
        stored.mode === "image_to_video"
          ? "image_to_video"
          : "text_to_video",
      prompt: typeof stored.prompt === "string" ? stored.prompt : "",
      modelId: typeof stored.modelId === "string" ? stored.modelId : "",
      aspectRatio:
        typeof stored.aspectRatio === "string" ? stored.aspectRatio : "16:9",
      resolution:
        typeof stored.resolution === "string" ? stored.resolution : "720p",
      duration:
        typeof stored.duration === "string" ? stored.duration : "8s",
      generateAudio: stored.generateAudio === true,
      fixedLens: stored.fixedLens === true,
      remoteImageUrls: Array.isArray(stored.remoteImageUrls)
        ? stored.remoteImageUrls.map((url) => (isHttpUrl(url) ? url : null))
        : [],
      remoteAudioUrl: isHttpUrl(stored.remoteAudioUrl)
        ? stored.remoteAudioUrl
        : null,
      audioName:
        typeof stored.audioName === "string"
          ? stored.audioName.slice(0, 300)
          : null,
    };
  } catch {
    return null;
  }
}
