export const MAX_GENERATION_IMAGE_BYTES = 10 * 1024 * 1024;

const OPTIMIZE_THRESHOLD_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE_EDGE = 3072;
const DEFAULT_WEBP_QUALITY = 0.9;

type OptimizeGenerationImageOptions = {
  maxEdge?: number;
  webpQuality?: number;
  processSmallFiles?: boolean;
};

export async function optimizeGenerationImage(
  file: File,
  options: OptimizeGenerationImageOptions = {},
) {
  if (!file.size || file.size > MAX_GENERATION_IMAGE_BYTES) {
    throw new Error("image_size_invalid");
  }
  const maxEdge = options.maxEdge ?? MAX_IMAGE_EDGE;
  const webpQuality = options.webpQuality ?? DEFAULT_WEBP_QUALITY;
  if (
    (!options.processSmallFiles && file.size < OPTIMIZE_THRESHOLD_BYTES) ||
    typeof createImageBitmap !== "function"
  ) {
    return file;
  }

  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return file;
    }
    context.drawImage(bitmap, 0, 0, width, height);
    bitmap.close();
    let optimized = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", webpQuality),
    );
    // iOS can fall back to PNG when WebP encoding is unavailable. Do not
    // relabel PNG as WebP or submit a resized file larger than the API limit.
    if (
      optimized && file.type === "image/jpeg" &&
      (optimized.type !== "image/webp" || optimized.size > MAX_GENERATION_IMAGE_BYTES)
    ) {
      optimized = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", webpQuality),
      );
    }
    if (
      !optimized?.size ||
      optimized.size > MAX_GENERATION_IMAGE_BYTES ||
      !["image/webp", "image/jpeg", "image/png"].includes(optimized.type) ||
      (scale === 1 && optimized.size >= file.size)
    ) return file;
    const extension = optimized.type === "image/jpeg" ? "jpg" : optimized.type.split("/")[1];
    return new File([optimized], `${file.name.replace(/\.[^.]+$/, "") || "image"}.${extension}`, {
      type: optimized.type,
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  }
}
