"use client";
import { readableUploadFile, uploadFileFingerprint } from "./upload-file-snapshot";

import { fetchAssetUpload } from "@/lib/asset-upload-fetch";

const CACHE_KEY = "phototea:video-image-upload-cache:v1";
const CACHE_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_CACHE_ENTRIES = 30;


type UploadCacheEntry = {
  url: string;
  savedAt: number;
};

type UploadCache = Record<string, UploadCacheEntry>;

const inFlightUploads = new Map<string, Promise<string>>();

function isHttpUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    (value.startsWith("https://") || value.startsWith("http://"))
  );
}

function getFileFingerprint(file: File) {
  return uploadFileFingerprint(file);
}

function getSizeBucket(size: number) {
  if (size < 1024 * 1024) return "<1 MB";
  if (size < 5 * 1024 * 1024) return "1–5 MB";
  if (size < 10 * 1024 * 1024) return "5–10 MB";
  return ">=10 MB";
}

function readCache(): UploadCache {
  if (typeof window === "undefined") return {};
  try {
    const parsed = JSON.parse(
      window.sessionStorage.getItem(CACHE_KEY) || "{}",
    ) as UploadCache;
    const now = Date.now();
    return Object.fromEntries(
      Object.entries(parsed).filter(
        ([, entry]) =>
          isHttpUrl(entry?.url) &&
          Number.isFinite(entry?.savedAt) &&
          now - entry.savedAt < CACHE_TTL_MS,
      ),
    );
  } catch {
    return {};
  }
}

function writeCache(cache: UploadCache) {
  if (typeof window === "undefined") return;
  try {
    const entries = Object.entries(cache)
      .sort(([, left], [, right]) => right.savedAt - left.savedAt)
      .slice(0, MAX_CACHE_ENTRIES);
    window.sessionStorage.setItem(
      CACHE_KEY,
      JSON.stringify(Object.fromEntries(entries)),
    );
  } catch {
    // Upload still works when sessionStorage is unavailable.
  }
}

export async function uploadVideoImageWithCache(
  file: File,
  context = "ai_video_reference",
): Promise<string> {
  file = await readableUploadFile(file);
  const fingerprint = await getFileFingerprint(file);
  const cached = readCache()[fingerprint];
  if (cached) {
    safeMetric("info", {
      context,
      result: "cache_hit",
      duration_ms: 0,
      size_bytes: file.size,
      size_bucket: getSizeBucket(file.size),
    });
    return cached.url;
  }

  const inFlight = inFlightUploads.get(fingerprint);
  if (inFlight) return inFlight;

  const uploadPromise = (async () => {
    const startedAt = performance.now();
    let status = 0;

    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetchAssetUpload("/api/upload-video-asset/", {
        method: "POST",
        body: form,
      });
      status = response.status;
      const data = await response.json().catch(() => null);
      if (response.ok && data?.success && isHttpUrl(data.url)) {
        const cache = readCache();
        cache[fingerprint] = { url: data.url, savedAt: Date.now() };
        writeCache(cache);

        safeMetric("info", {
          context,
          result: "success",
          duration_ms: Math.round(performance.now() - startedAt),
          status,
          size_bytes: file.size,
          size_bucket: getSizeBucket(file.size),
        });
        return data.url as string;
      }
        throw new Error(data?.error || `upload_failed_${response.status}`);
    } catch (error) {
      safeMetric("error", {
        context,
        result:
          error instanceof Error && error.name === "AbortError"
            ? "timeout"
            : "failure",
        duration_ms: Math.round(performance.now() - startedAt),
        status,
        size_bytes: file.size,
        size_bucket: getSizeBucket(file.size),
      });
      throw error;
    } finally {
      inFlightUploads.delete(fingerprint);
    }
  })();

  inFlightUploads.set(fingerprint, uploadPromise);
  return uploadPromise;
}

function safeMetric(level: "info" | "error", data: unknown) {
  try { console[level]("[IMAGE_UPLOAD_CLIENT]", data); } catch { /* Optional diagnostics. */ }
}
