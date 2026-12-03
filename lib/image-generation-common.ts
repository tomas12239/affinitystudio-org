import { getUuid } from "@/lib/hash";
import { base64ToArrayBuffer, newStorage } from "@/lib/storage";

function getImageMeta(contentType: string) {
  if (contentType.includes("jpeg") || contentType.includes("jpg")) {
    return { contentType: "image/jpeg", ext: "jpg" };
  }

  if (contentType.includes("webp")) {
    return { contentType: "image/webp", ext: "webp" };
  }

  return { contentType: "image/png", ext: "png" };
}

export async function ensurePublicUrls(
  urls: string[],
  userUuid: string,
  prefix: string = "generated-inputs"
): Promise<string[]> {
  const storage = newStorage();
  const results: string[] = [];

  console.log("[image-generation-common] ensurePublicUrls:start", {
    userUuid,
    prefix,
    inputCount: urls.length,
  });

  for (const url of urls) {
    if (typeof url !== "string" || !url) {
      console.log("[image-generation-common] ensurePublicUrls:skip-invalid", {
        userUuid,
        prefix,
      });
      continue;
    }

    if (!url.startsWith("data:")) {
      console.log("[image-generation-common] ensurePublicUrls:keep-public-url", {
        userUuid,
        prefix,
      });
      results.push(url);
      continue;
    }

    try {
      const [header = "", base64Data = ""] = url.split(",");
      const match = header.match(/^data:(.+?);base64$/);
      const meta = getImageMeta(match?.[1] || "image/png");
      const buffer = base64ToArrayBuffer(base64Data);

      const uploaded = await storage.uploadFile({
        body: buffer,
        key: `${prefix}/${userUuid}/${getUuid()}.${meta.ext}`,
        contentType: meta.contentType,
        disposition: "inline",
      });

      if (uploaded?.url) {
        console.log("[image-generation-common] ensurePublicUrls:uploaded", {
          userUuid,
          prefix,
          contentType: meta.contentType,
        });
        results.push(uploaded.url);
      }
    } catch (error) {
      console.error("[image-generation-common] upload data url failed", error);
    }
  }

  console.log("[image-generation-common] ensurePublicUrls:done", {
    userUuid,
    prefix,
    outputCount: results.length,
  });

  return results;
}

export async function downloadAndUploadToR2(
  originalUrl: string,
  userUuid: string,
  generationUuid?: string
) {
  console.log("[image-generation-common] downloadAndUploadToR2:start", {
    userUuid,
  });
  const response = await fetch(originalUrl);
  if (!response.ok) {
    throw new Error(`Failed to fetch generated image: ${response.status}`);
  }

  const contentType = response.headers.get("content-type") || "image/png";
  const { contentType: finalContentType, ext } = getImageMeta(contentType);
  const imageBuffer = await response.arrayBuffer();
  const storage = newStorage();
  console.log("[image-generation-common] downloadAndUploadToR2:downloaded", {
    userUuid,
    contentType,
    finalContentType,
    bytes: imageBuffer.byteLength,
  });

  const uploaded = await storage.uploadFile({
    body: imageBuffer,
    key: `generated-images/${userUuid}/${generationUuid || getUuid()}.${ext}`,
    contentType: finalContentType,
  });

  console.log("[image-generation-common] downloadAndUploadToR2:uploaded", {
    userUuid,
  });

  return uploaded;
}
