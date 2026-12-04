"use client";
import { readableUploadFile, uploadFileFingerprint } from "./upload-file-snapshot";
import { fetchAssetUpload } from "@/lib/asset-upload-fetch";

const CACHE_KEY = "affinitystudio:upscale-upload-cache:v1";
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_ENTRIES = 20;
const CACHE_ENABLED =
  process.env.NEXT_PUBLIC_UPSCAYL_UPLOAD_CACHE_ENABLED !== "false";

type UploadCacheEntry = {
  url: string;
  savedAt: number;
};

type UploadCache = Record<string, UploadCacheEntry>;

const inFlightUploads = new Map<string, Promise<string>>();

function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function fileFingerprint(file: File, userScope: string) {
  return uploadFileFingerprint(file, userScope);
}

function readCache(): UploadCache {
  if (!CACHE_ENABLED || typeof window === "undefined") return {};
  try {
    const parsed = JSON.parse(
      window.sessionStorage.getItem(CACHE_KEY) || "{}",
    ) as UploadCache;
    const now = Date.now();
    return Object.fromEntries(
      Object.entries(parsed).filter(
        ([, entry]) =>
          isHttpsUrl(entry?.url) &&
          Number.isFinite(entry.savedAt) &&
          now - entry.savedAt < CACHE_TTL_MS,
      ),
    );
  } catch {
    return {};
  }
}

function writeCache(cache: UploadCache) {
  if (!CACHE_ENABLED || typeof window === "undefined") return;
  try {
    const entries = Object.entries(cache)
      .sort(([, left], [, right]) => right.savedAt - left.savedAt)
      .slice(0, MAX_CACHE_ENTRIES);
    window.sessionStorage.setItem(
      CACHE_KEY,
      JSON.stringify(Object.fromEntries(entries)),
    );
  } catch {
    // Uploads still work when sessionStorage is unavailable.
  }
}

function readFileAsDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("invalid_file"));
    reader.onerror = () => reject(reader.error || new Error("file_read_failed"));
    reader.readAsDataURL(file);
  });
}

export async function uploadUpscaylImage(
  file: File,
  userScope: string,
): Promise<string> {
  file = await readableUploadFile(file);
  const fingerprint = await fileFingerprint(file, userScope);
  const cached = readCache()[fingerprint];
  if (cached) return cached.url;

  const inFlight = inFlightUploads.get(fingerprint);
  if (inFlight) return inFlight;

  const uploadPromise = (async () => {
    const dataUrl = await readFileAsDataUrl(file);
    const response = await fetchAssetUpload("/api/upload-generation-images/", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageUrls: [dataUrl] }),
    });
    const payload = await response.json().catch(() => ({}));
    const url = payload.image_urls?.[0];
    if (!response.ok || !isHttpsUrl(url)) throw new Error(payload.error || `upload_failed_${response.status}`);
    const cache = readCache();
    cache[fingerprint] = { url, savedAt: Date.now() };
    writeCache(cache);
    return url;
  })().finally(() => {
    inFlightUploads.delete(fingerprint);
  });

  inFlightUploads.set(fingerprint, uploadPromise);
  return uploadPromise;
}
