"use client";

export const MAX_BROWSER_UPSCALE_OUTPUT_PIXELS = 36_000_000;
export const MAX_MOBILE_BROWSER_4X_OUTPUT_PIXELS = 16_000_000;

export type BrowserUpscaleFormat = "jpg" | "png" | "webp";
export type BrowserUpscaleScale = 2 | 4;

export type BrowserUpscaleResult = {
  blob: Blob;
  inputWidth: number;
  inputHeight: number;
  outputWidth: number;
  outputHeight: number;
  durationMs: number;
  actualScale: number;
  adjusted: boolean;
};

type DecodedBrowserImage = {
  source: CanvasImageSource;
  width: number;
  height: number;
  close: () => void;
};

const MIME_TYPES: Record<BrowserUpscaleFormat, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

const readSource = async (source: Blob | string) => {
  if (source instanceof Blob) return source;
  try {
    const response = await fetch(source, { mode: "cors" });
    if (!response.ok) throw new Error("SOURCE_IMAGE_FETCH_FAILED");
    return response.blob();
  } catch {
    throw new Error("SOURCE_IMAGE_FETCH_FAILED");
  }
};

export function getBrowserUpscaleInputPixelLimit(
  scale: BrowserUpscaleScale,
  isMobile: boolean,
) {
  const outputPixelLimit =
    scale === 4 && isMobile
      ? MAX_MOBILE_BROWSER_4X_OUTPUT_PIXELS
      : MAX_BROWSER_UPSCALE_OUTPUT_PIXELS;
  return Math.floor(outputPixelLimit / (scale * scale));
}

export function getBrowserUpscalePlan(width: number, height: number, scale: BrowserUpscaleScale, isMobile: boolean) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new Error("Invalid image dimensions");
  }
  const maxPixels = getBrowserUpscaleInputPixelLimit(scale, isMobile) * scale * scale;
  const maxSide = isMobile ? 8192 : 16384;
  const ratio = Math.min(scale, Math.sqrt(maxPixels / (width * height)), maxSide / width, maxSide / height);
  const outputWidth = Math.max(1, Math.floor(width * ratio));
  const outputHeight = Math.max(1, Math.floor(height * ratio));
  return {
    outputWidth, outputHeight,
    actualScale: Math.min(outputWidth / width, outputHeight / height),
    adjusted: outputWidth !== width * scale || outputHeight !== height * scale,
  };
}

export function isBrowserUpscaleInputTooLarge(
  width: number,
  height: number,
  scale: BrowserUpscaleScale,
  isMobile: boolean,
) {
  return width * height > getBrowserUpscaleInputPixelLimit(scale, isMobile);
}

export function getBrowserUpscaleConcurrency(
  scale: BrowserUpscaleScale,
  isMobile: boolean,
  dimensions: Array<{ width?: number; height?: number }>,
) {
  if (isMobile) return 1;
  const memory = typeof navigator === "undefined" ? undefined : (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (memory && memory <= 4) return 1;

  const hasLargeOutput = dimensions.some(({ width, height }) =>
    width && height ? width * height * scale * scale > 16_000_000 : false,
  );
  return hasLargeOutput ? 1 : 2;
}

const decodeWithHtmlImage = (sourceBlob: Blob) =>
  new Promise<DecodedBrowserImage>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(sourceBlob);
    const image = document.createElement("img");
    let settled = false;
    const cleanup = () => {
      window.clearTimeout(timeoutId);
      image.onload = null;
      image.onerror = null;
      image.removeAttribute("src");
      URL.revokeObjectURL(objectUrl);
    };
    const timeoutId = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("SOURCE_IMAGE_DECODE_FAILED"));
    }, 30_000);

    image.onload = () => {
      if (settled) return;
      settled = true;
      if (!image.naturalWidth || !image.naturalHeight) {
        cleanup();
        reject(new Error("SOURCE_IMAGE_DECODE_FAILED"));
        return;
      }
      window.clearTimeout(timeoutId);
      resolve({
        source: image,
        width: image.naturalWidth,
        height: image.naturalHeight,
        close: cleanup,
      });
    };
    image.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("SOURCE_IMAGE_DECODE_FAILED"));
    };
    image.src = objectUrl;
  });

const decodeSource = async (sourceBlob: Blob): Promise<DecodedBrowserImage> => {
  if (!sourceBlob.size) throw new Error("SOURCE_IMAGE_EMPTY");
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(sourceBlob);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      };
    } catch {
      // Firefox and some mobile browsers reject files that an HTML image can
      // still decode. Fall through to the object-URL decoder once.
    }
  }

  return decodeWithHtmlImage(sourceBlob);
};

const canvasToBlob = (
  canvas: HTMLCanvasElement,
  format: BrowserUpscaleFormat,
) =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob
          ? resolve(blob)
          : reject(new Error("The browser could not encode the enhanced image")),
      MIME_TYPES[format],
      format === "png" ? undefined : 0.94,
    );
  });

/**
 * A privacy-first local upscaler. Decoding, interpolation, light clarity/color
 * enhancement, and encoding all happen in the customer's browser.
 */
export async function upscaleImageInBrowser(
  source: Blob | string,
  format: BrowserUpscaleFormat = "png",
  scale: BrowserUpscaleScale = 2,
  options: { isMobile?: boolean; fitLargeImages?: boolean } = {},
): Promise<BrowserUpscaleResult> {
  if (typeof document === "undefined") {
    throw new Error("Browser image upscaling is unavailable");
  }

  const startedAt = performance.now();
  const sourceBlob = await readSource(source);
  const decoded = await decodeSource(sourceBlob);
  let canvas: HTMLCanvasElement | undefined;

  try {
    const inputWidth = decoded.width;
    const inputHeight = decoded.height;
    const plan = getBrowserUpscalePlan(inputWidth, inputHeight, scale, Boolean(options.isMobile));
    const outputWidth = options.fitLargeImages ? plan.outputWidth : inputWidth * scale;
    const outputHeight = options.fitLargeImages ? plan.outputHeight : inputHeight * scale;

    if (outputWidth * outputHeight > MAX_BROWSER_UPSCALE_OUTPUT_PIXELS) {
      throw new Error("The image is too large for browser upscaling");
    }

    canvas = document.createElement("canvas");
    canvas.width = outputWidth;
    canvas.height = outputHeight;
    const context = canvas.getContext("2d", { alpha: format !== "jpg" });
    if (!context) throw new Error("Canvas is unavailable");

    if (format === "jpg") {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, outputWidth, outputHeight);
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.filter = "contrast(1.04) saturate(1.025)";
    context.drawImage(decoded.source, 0, 0, outputWidth, outputHeight);
    context.filter = "none";

    const blob = await canvasToBlob(canvas, format);
    return {
      blob,
      inputWidth,
      inputHeight,
      outputWidth,
      outputHeight,
      actualScale: options.fitLargeImages ? plan.actualScale : scale,
      adjusted: Boolean(options.fitLargeImages && plan.adjusted),
      durationMs: Math.max(0, Math.round(performance.now() - startedAt)),
    };
  } finally {
    decoded.close();
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}
