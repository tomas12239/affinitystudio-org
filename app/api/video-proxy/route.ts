import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Range, Content-Type",
};
const UPSTREAM_TIMEOUT_MS = 12_000;

function normalizeOrigin(value?: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

function isAllowedVideoUrl(rawUrl: string) {
  let target: URL;
  try {
    target = new URL(rawUrl);
  } catch {
    return false;
  }
  if (target.protocol !== "https:") return false;
  const allowedOrigins = [
    normalizeOrigin(process.env.STORAGE_DOMAIN),
    normalizeOrigin(process.env.NEXT_PUBLIC_STORAGE_DOMAIN),
  ].filter(Boolean);
  return allowedOrigins.some((origin) => target.origin === origin);
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get("url");
  if (!url || !isAllowedVideoUrl(url)) {
    return NextResponse.json({ error: "invalid_video_url" }, { status: 400, headers: CORS_HEADERS });
  }

  const upstreamHeaders: HeadersInit = {};
  const range = request.headers.get("range");
  if (range) upstreamHeaders.Range = range;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  let upstream: Response;
  try {
    upstream = await fetch(url, { headers: upstreamHeaders, signal: controller.signal });
  } catch (error) {
    const isTimeout = error instanceof DOMException && error.name === "AbortError";
    console.warn("[video:proxy] upstream request failed", {
      isTimeout,
      host: new URL(url).host,
      range: range || null,
    });
    return NextResponse.json(
      { error: isTimeout ? "video_fetch_timeout" : "video_fetch_failed" },
      { status: isTimeout ? 504 : 502, headers: CORS_HEADERS }
    );
  } finally {
    clearTimeout(timeout);
  }

  if (!upstream.ok && upstream.status !== 206) {
    return NextResponse.json({ error: "video_fetch_failed" }, { status: upstream.status, headers: CORS_HEADERS });
  }

  const headers = new Headers(CORS_HEADERS);
  headers.set("Content-Type", upstream.headers.get("content-type") || "video/mp4");
  headers.set("Accept-Ranges", upstream.headers.get("accept-ranges") || "bytes");
  headers.set("Cache-Control", "public, max-age=3600");
  for (const header of ["content-length", "content-range", "etag", "last-modified"]) {
    const value = upstream.headers.get(header);
    if (value) headers.set(header, value);
  }
  console.info("[video:proxy] streaming R2 video", { status: upstream.status, range: range || null });
  return new NextResponse(upstream.body, { status: upstream.status, headers });
}
