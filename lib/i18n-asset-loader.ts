/**
 * Runtime loader for non-English i18n JSON payloads stored under `public/_i18n/`.
 *
 * Keeping the 14 non-English locale packs (210 JSON files, ~3.15 MiB inlined in JS)
 * out of the Cloudflare Worker bundle keeps `handler.mjs` lean and prevents
 * Cloudflare Workers Error 1102 (128 MiB isolate RAM cap) under multi-locale traffic.
 *
 * Resolution order:
 *   1. Tiny bounded in-memory LRU cache (max 6 entries -> < 500 KiB RAM cap).
 *   2. Cloudflare Static Assets binding (`env.ASSETS.fetch(...)`, edge-local < 1ms).
 *   3. Node.js filesystem (`public/_i18n/...`) for `next dev`, `next build`, and `next start`.
 */

interface AssetsFetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

const MAX_CACHE_ENTRIES = 6;

function getCache(): Map<string, unknown> {
  const g = globalThis as typeof globalThis & {
    __affinityI18nAssetCache?: Map<string, unknown>;
  };
  if (!g.__affinityI18nAssetCache) {
    g.__affinityI18nAssetCache = new Map<string, unknown>();
  }
  return g.__affinityI18nAssetCache;
}

function cacheGet<T>(key: string): T | undefined {
  const cache = getCache();
  if (!cache.has(key)) return undefined;
  const val = cache.get(key) as T;
  // Refresh recency for LRU eviction
  cache.delete(key);
  cache.set(key, val);
  return val;
}

function cacheSet(key: string, value: unknown): void {
  const cache = getCache();
  if (cache.has(key)) {
    cache.delete(key);
  } else if (cache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(key, value);
}

async function getAssetsBinding(): Promise<AssetsFetcher | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    let ctx: { env?: unknown } | undefined;
    try {
      ctx = getCloudflareContext();
    } catch {
      ctx = await getCloudflareContext({ async: true });
    }
    const assets = (ctx?.env as { ASSETS?: AssetsFetcher } | undefined)?.ASSETS;
    if (assets && typeof assets.fetch === "function") {
      return assets;
    }
  } catch {
    // Running outside Cloudflare Workers (local Node dev/build/start)
  }
  return null;
}

export async function loadLocaleAssetJson<T>(
  relativePath: string,
): Promise<T | null> {
  const cleanPath = relativePath.replace(/^\/+/, "");
  if (cleanPath.includes("..")) {
    return null;
  }

  const cached = cacheGet<T>(cleanPath);
  if (cached !== undefined) {
    return cached;
  }

  // 1. Cloudflare Workers Static Assets binding (production & wrangler preview)
  const assets = await getAssetsBinding();
  if (assets) {
    try {
      const response = await assets.fetch(
        new Request(`https://www.affinitystudio.org/_i18n/${cleanPath}`),
      );
      if (response.ok) {
        const parsed = (await response.json()) as T;
        cacheSet(cleanPath, parsed);
        return parsed;
      }
    } catch {
      // Fall through to filesystem fallback
    }
  }

  // 2. Local Node.js filesystem fallback (next dev / next build / next start)
  try {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    const fullPath = path.join(
      process.cwd(),
      "public",
      "_i18n",
      ...cleanPath.split("/"),
    );
    const raw = await fs.readFile(fullPath, "utf-8");
    const parsed = JSON.parse(raw) as T;
    cacheSet(cleanPath, parsed);
    return parsed;
  } catch {
    return null;
  }
}
