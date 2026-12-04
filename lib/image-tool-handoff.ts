"use client";

export type ImageToolHandoffTarget =
  | "regenerate-image"
  | "upscale"
  | "remove-background"
  | "remove-watermark";

export type ImageToolHandoff = {
  target: ImageToolHandoffTarget;
  imageUrl: string;
  prompt?: string;
  aspectRatio?: string;
  generationMode?: "t2i" | "edit";
  createdAt: number;
};

const STORAGE_KEY = "affinitystudio:image-tool-handoff:v1";
const HANDOFF_TTL_MS = 15 * 60 * 1000;

function normalizeRemoteImageUrl(value: unknown) {
  if (typeof value !== "string") return null;

  try {
    const url = new URL(
      value,
      typeof window === "undefined" ? undefined : window.location.origin,
    );
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

export function saveImageToolHandoff(
  target: ImageToolHandoffTarget,
  input: Omit<ImageToolHandoff, "target" | "createdAt">,
) {
  if (typeof window === "undefined") {
    return false;
  }

  try {
    const imageUrl = normalizeRemoteImageUrl(input.imageUrl);
    if (!imageUrl) return false;

    const handoff: ImageToolHandoff = {
      target,
      imageUrl,
      prompt: input.prompt?.slice(0, 1_000),
      aspectRatio: input.aspectRatio?.slice(0, 20),
      generationMode: input.generationMode,
      createdAt: Date.now(),
    };
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(handoff));
    return true;
  } catch {
    return false;
  }
}

export function consumeImageToolHandoff(
  target: ImageToolHandoffTarget,
): ImageToolHandoff | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;

    const handoff = JSON.parse(raw) as Partial<ImageToolHandoff>;
    const imageUrl = normalizeRemoteImageUrl(handoff.imageUrl);
    const isValid =
      handoff.target === target &&
      Boolean(imageUrl) &&
      typeof handoff.createdAt === "number" &&
      Date.now() - handoff.createdAt <= HANDOFF_TTL_MS;

    if (!isValid) {
      if (
        typeof handoff.createdAt !== "number" ||
        Date.now() - handoff.createdAt > HANDOFF_TTL_MS
      ) {
        window.sessionStorage.removeItem(STORAGE_KEY);
      }
      return null;
    }

    window.sessionStorage.removeItem(STORAGE_KEY);
    return { ...handoff, imageUrl } as ImageToolHandoff;
  } catch {
    return null;
  }
}

function extensionForMimeType(mimeType: string) {
  if (mimeType === "image/png") return "png";
  if (mimeType === "image/webp") return "webp";
  return "jpg";
}

export async function imageHandoffToFile(imageUrl: string) {
  const normalizedUrl = normalizeRemoteImageUrl(imageUrl);
  if (!normalizedUrl) throw new Error("invalid_image_url");

  const response = await fetch(normalizedUrl, { credentials: "omit" });
  if (!response.ok) throw new Error("image_fetch_failed");

  const blob = await response.blob();
  if (!blob.type.startsWith("image/")) throw new Error("invalid_image_type");

  return new File(
    [blob],
    `affinitystudio-result.${extensionForMimeType(blob.type)}`,
    { type: blob.type },
  );
}
