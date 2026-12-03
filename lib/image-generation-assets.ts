import { createHash } from "node:crypto";

import { base64ToArrayBuffer, newStorage } from "@/lib/storage";

const MAX_INPUT_BYTES = 10 * 1024 * 1024;
const MAX_INPUT_PIXELS = 30_000_000;
const MAX_OUTPUT_BYTES = 30 * 1024 * 1024;
const MAX_OUTPUT_PIXELS = 40_000_000;
const DATA_IMAGE_PATTERN = /^data:image\/(png|jpe?g|webp);base64,/i;
const LOG_PREFIX = "[ImageRouter]";

type InspectedImage = {
  bytes: Uint8Array;
  contentType: "image/png" | "image/jpeg" | "image/webp";
  extension: "png" | "jpg" | "webp";
  width: number;
  height: number;
};

function readUInt16BE(bytes: Uint8Array, offset: number) {
  return (bytes[offset] << 8) + bytes[offset + 1];
}

function readUInt16LE(bytes: Uint8Array, offset: number) {
  return bytes[offset] + (bytes[offset + 1] << 8);
}

function readUInt24LE(bytes: Uint8Array, offset: number) {
  return bytes[offset] + (bytes[offset + 1] << 8) + (bytes[offset + 2] << 16);
}

function readUInt32BE(bytes: Uint8Array, offset: number) {
  return (
    bytes[offset] * 0x1000000 +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function inspectImageBytes(
  bytes: Uint8Array,
  maxBytes: number,
  maxPixels: number,
): InspectedImage {
  if (!bytes.byteLength || bytes.byteLength > maxBytes) {
    throw new Error("image_size_invalid");
  }

  let contentType: InspectedImage["contentType"] | undefined;
  let extension: InspectedImage["extension"] | undefined;
  let width = 0;
  let height = 0;

  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    contentType = "image/png";
    extension = "png";
    width = readUInt32BE(bytes, 16);
    height = readUInt32BE(bytes, 20);
  } else if (bytes.length >= 10 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    contentType = "image/jpeg";
    extension = "jpg";
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      const marker = bytes[offset + 1];
      const length = readUInt16BE(bytes, offset + 2);
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        ![0xc4, 0xc8, 0xcc].includes(marker)
      ) {
        height = readUInt16BE(bytes, offset + 5);
        width = readUInt16BE(bytes, offset + 7);
        break;
      }
      if (length < 2) break;
      offset += 2 + length;
    }
  } else if (
    bytes.length >= 30 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    contentType = "image/webp";
    extension = "webp";
    const chunk = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (chunk === "VP8X") {
      width = readUInt24LE(bytes, 24) + 1;
      height = readUInt24LE(bytes, 27) + 1;
    } else if (chunk === "VP8 ") {
      width = readUInt16LE(bytes, 26) & 0x3fff;
      height = readUInt16LE(bytes, 28) & 0x3fff;
    } else if (chunk === "VP8L" && bytes.length >= 25) {
      const b0 = bytes[21];
      const b1 = bytes[22];
      const b2 = bytes[23];
      const b3 = bytes[24];
      width = 1 + (((b1 & 0x3f) << 8) | b0);
      height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    }
  }

  if (!contentType || !extension || !width || !height) {
    throw new Error("image_format_invalid");
  }
  if (width * height > maxPixels) {
    throw new Error("image_resolution_too_large");
  }
  return { bytes, contentType, extension, width, height };
}

function assertSafeHttpsUrl(value: string) {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error("image_url_invalid");
  }
  const hostname = parsed.hostname.toLowerCase();
  const privateHost =
    hostname === "localhost" ||
    hostname === "::1" ||
    hostname === "0.0.0.0" ||
    /^127\./.test(hostname) ||
    /^10\./.test(hostname) ||
    /^192\.168\./.test(hostname) ||
    /^169\.254\./.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(hostname);
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    privateHost
  ) {
    throw new Error("image_url_not_allowed");
  }
}

export async function prepareGenerationInputUrls(input: {
  urls: string[];
  userUuid: string;
  prefix?: string;
}) {
  const storage = newStorage();
  const prefix = input.prefix || "generation-inputs";
  const results: string[] = [];

  for (const value of input.urls) {
    if (typeof value !== "string" || !value) throw new Error("invalid_image_data");
    if (!value.startsWith("data:")) {
      assertSafeHttpsUrl(value);
      results.push(value);
      continue;
    }
    if (!DATA_IMAGE_PATTERN.test(value)) throw new Error("invalid_image_data");
    const comma = value.indexOf(",");
    const bytes = new Uint8Array(base64ToArrayBuffer(value.slice(comma + 1)));
    const image = inspectImageBytes(bytes, MAX_INPUT_BYTES, MAX_INPUT_PIXELS);
    const digest = createHash("sha256").update(bytes).digest("hex").slice(0, 32);
    const key = `${prefix}/${input.userUuid}/${digest}.${image.extension}`;
    const uploaded = await storage.uploadFile({
      body: image.bytes,
      key,
      contentType: image.contentType,
      disposition: "inline",
    });
    if (!uploaded?.url) throw new Error("upload_failed");
    results.push(uploaded.url);
  }

  if (results.length !== input.urls.length) throw new Error("upload_failed");
  return results;
}

function retryableDownloadStatus(status: number) {
  return status === 404 || status === 408 || status === 429 || status >= 500;
}

async function uploadGeneratedImage(input: {
  image: InspectedImage;
  userUuid: string;
  generationUuid: string;
  provider: string;
}) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const uploaded = await newStorage().uploadFile({
        body: input.image.bytes,
        key: `generated-images/${input.userUuid}/${input.generationUuid}.${input.image.extension}`,
        contentType: input.image.contentType,
        disposition: "inline",
      });
      if (!uploaded?.url) throw new Error("r2_upload_missing_url");
      return {
        url: uploaded.url,
        contentType: input.image.contentType,
        width: input.image.width,
        height: input.image.height,
        bytes: input.image.bytes.byteLength,
      };
    } catch (error) {
      lastError = error;
      if (attempt === 3) throw error;
      console.warn(LOG_PREFIX, {
        event: "result_r2_upload_retry_scheduled",
        generationId: input.generationUuid,
        provider: input.provider,
        attempt,
        nextAttempt: attempt + 1,
        retryInMs: attempt * 500,
        error: error instanceof Error ? error.message : String(error),
      });
      await new Promise((resolve) => setTimeout(resolve, attempt * 500));
    }
  }
  throw lastError || new Error("r2_upload_failed");
}

export async function validateAndStoreGeneratedImageDataUrl(input: {
  dataUrl: string;
  userUuid: string;
  generationUuid: string;
  provider: string;
}) {
  if (!DATA_IMAGE_PATTERN.test(input.dataUrl)) {
    throw new Error("generated_image_data_invalid");
  }
  const comma = input.dataUrl.indexOf(",");
  const bytes = new Uint8Array(
    base64ToArrayBuffer(input.dataUrl.slice(comma + 1)),
  );
  const image = inspectImageBytes(bytes, MAX_OUTPUT_BYTES, MAX_OUTPUT_PIXELS);
  return uploadGeneratedImage({
    image,
    userUuid: input.userUuid,
    generationUuid: input.generationUuid,
    provider: input.provider,
  });
}

export async function downloadValidateAndStoreGeneratedImage(input: {
  sourceUrl: string;
  userUuid: string;
  generationUuid: string;
  provider: string;
  headers?: Record<string, string>;
}) {
  assertSafeHttpsUrl(input.sourceUrl);
  let lastError: unknown;

  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(input.sourceUrl, {
        headers: input.headers,
        ...(input.headers ? {redirect: "manual" as const} : {}),
        signal: AbortSignal.timeout(30_000),
      });
      if (!response.ok) {
        const error = new Error(`generated_image_download_http_${response.status}`);
        if (!retryableDownloadStatus(response.status)) throw error;
        if (attempt === 3) throw error;
        lastError = error;
        console.warn(LOG_PREFIX, {
          event: "result_download_retry_scheduled",
          generationId: input.generationUuid,
          provider: input.provider,
          attempt,
          nextAttempt: attempt + 1,
          retryInMs: attempt * 500,
          error: error.message,
        });
      } else {
        const declaredLength = Number(response.headers.get("content-length"));
        if (Number.isFinite(declaredLength) && declaredLength > MAX_OUTPUT_BYTES) {
          throw new Error("generated_image_too_large");
        }
        const contentType = (response.headers.get("content-type") || "")
          .split(";")[0]
          .toLowerCase();
        if (!contentType.startsWith("image/")) {
          throw new Error("generated_result_not_image");
        }
        const bytes = new Uint8Array(await response.arrayBuffer());
        const image = inspectImageBytes(bytes, MAX_OUTPUT_BYTES, MAX_OUTPUT_PIXELS);
        return uploadGeneratedImage({
          image,
          userUuid: input.userUuid,
          generationUuid: input.generationUuid,
          provider: input.provider,
        });
      }
    } catch (error) {
      lastError = error;
      const message = error instanceof Error ? error.message : String(error);
      const transient =
        /timeout|timed out|fetch failed|network|socket|connection|download_http_(404|408|429|5\d\d)/i.test(
          message,
        );
      if (!transient || attempt === 3) throw error;
      console.warn(LOG_PREFIX, {
        event: "result_download_retry_scheduled",
        generationId: input.generationUuid,
        provider: input.provider,
        attempt,
        nextAttempt: attempt + 1,
        retryInMs: attempt * 500,
        error: message.slice(0, 240),
      });
    }
    await new Promise((resolve) => setTimeout(resolve, attempt * 500));
  }
  throw lastError || new Error("generated_image_download_failed");
}
