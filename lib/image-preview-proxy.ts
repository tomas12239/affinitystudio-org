export const IMAGE_PREVIEW_PROXY_PATH = "/api/image-preview";

const DEFAULT_ALLOWED_R2_HOSTS = [
  "pub-493b48089f3141ea8218e87f9282f46d.r2.dev",
  "pub-7e27f4a2a38a44f8865a5fbb4ae45cba.r2.dev",
] as const;

export const ALLOWED_IMAGE_PREVIEW_PREFIXES = [
  "/generated-images/",
  "/upscale-results/",
  "/hd-photos/",
  "/background-remover/",
  "/image-cleanup/",
  "/face-swap-results/",
  "/source-images/",
] as const;

function extractHostname(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    return new URL(normalized).hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function getAllowedImagePreviewHosts(
  env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {},
): Set<string> {
  const hosts = new Set<string>(DEFAULT_ALLOWED_R2_HOSTS);
  for (const key of ["NEXT_PUBLIC_STORAGE_DOMAIN", "STORAGE_DOMAIN"] as const) {
    const host = extractHostname(env[key]);
    if (host) hosts.add(host);
  }
  return hosts;
}

export function isAllowedImagePreviewUrl(
  rawUrl: string | null | undefined,
  env?: Record<string, string | undefined>,
): boolean {
  if (!rawUrl || typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith("/")) return false;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.search || parsed.hash) return false;
  const allowedHosts = getAllowedImagePreviewHosts(env);
  if (!allowedHosts.has(parsed.hostname.toLowerCase())) return false;
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    return false;
  }
  if (decodedPath.includes("..") || decodedPath.includes("\\")) return false;
  return ALLOWED_IMAGE_PREVIEW_PREFIXES.some((prefix) => decodedPath.startsWith(prefix));
}

export function buildImagePreviewProxyUrl(
  rawUrl: string | null | undefined,
  env?: Record<string, string | undefined>,
): string | null {
  if (!isAllowedImagePreviewUrl(rawUrl, env)) return null;
  return `${IMAGE_PREVIEW_PROXY_PATH}?url=${encodeURIComponent(rawUrl!.trim())}`;
}

export function getFallbackImagePreviewUrl(
  src: string | null | undefined,
  env?: Record<string, string | undefined>,
): string | null {
  if (!src) return null;
  if (src.startsWith(IMAGE_PREVIEW_PROXY_PATH)) return null;
  return buildImagePreviewProxyUrl(src, env);
}
