import { NextRequest } from "next/server";
import { isAllowedImagePreviewUrl } from "@/lib/image-preview-proxy";

export const dynamic = "force-dynamic";

const ALLOWED_IMAGE_CONTENT_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "image/avif",
]);

function jsonError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(request: NextRequest) {
  const rawUrl = request.nextUrl.searchParams.get("url");
  if (!rawUrl || !isAllowedImagePreviewUrl(rawUrl)) {
    return jsonError("Preview URL is not allowed", 403);
  }

  let upstream: Response;
  try {
    upstream = await fetch(rawUrl, {
      method: "GET",
      redirect: "manual",
    });
  } catch {
    return jsonError("Failed to fetch upstream image", 502);
  }

  if (upstream.status === 404) {
    await upstream.body?.cancel();
    return jsonError("Image not found", 404);
  }

  if (upstream.status !== 200) {
    await upstream.body?.cancel();
    return jsonError(`Upstream returned ${upstream.status}`, 502);
  }

  const rawContentType = upstream.headers.get("content-type") || "";
  const contentType = rawContentType.split(";")[0].trim().toLowerCase();
  if (!ALLOWED_IMAGE_CONTENT_TYPES.has(contentType)) {
    await upstream.body?.cancel();
    return jsonError("Unsupported upstream media type", 502);
  }

  const headers = new Headers();
  headers.set("Content-Type", contentType);
  headers.set("Cache-Control", "public, max-age=3600, s-maxage=86400");
  headers.set("Cross-Origin-Resource-Policy", "same-origin");
  headers.set("X-Content-Type-Options", "nosniff");
  const etag = upstream.headers.get("etag");
  if (etag) headers.set("ETag", etag);

  return new Response(upstream.body, {
    status: 200,
    headers,
  });
}
