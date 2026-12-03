import type {
  StockImageCandidate,
  StockImageProvider,
} from "@/types/stock-image";

type PexelsPhoto = {
  id: number;
  width?: number;
  height?: number;
  url: string;
  photographer?: string;
  photographer_url?: string;
  src?: {
    original?: string;
    large2x?: string;
    large?: string;
  };
};

type PixabayHit = {
  id: number;
  pageURL: string;
  user?: string;
  user_id?: number;
  imageWidth?: number;
  imageHeight?: number;
  largeImageURL?: string;
  fullHDURL?: string;
};

type StockSearchOptions = {
  timeoutMs?: number;
  onRetry?: (event: {
    provider: StockImageProvider;
    attempt: number;
    reason: string;
  }) => void;
};

type StockFetchInit = RequestInit & {
  next?: { revalidate: number };
};

function isRetryableSearchStatus(status: number) {
  return status === 429 || status >= 500;
}

function getRetryDelayMs(response?: Response) {
  const retryAfterSeconds = Number(response?.headers.get("retry-after"));
  if (Number.isFinite(retryAfterSeconds) && retryAfterSeconds > 0) {
    return Math.min(500, retryAfterSeconds * 1_000);
  }
  return 200;
}

async function fetchStockSearch(
  provider: StockImageProvider,
  url: URL,
  init: StockFetchInit,
  options: StockSearchOptions,
) {
  const totalTimeoutMs = Math.max(
    500,
    Math.min(options.timeoutMs ?? 8_000, 8_000),
  );
  const deadline = Date.now() + totalTimeoutMs;
  let lastError: unknown;

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    const remaining = deadline - Date.now();
    if (remaining < 250) {
      throw lastError || new Error(`${provider}_search_timeout`);
    }

    try {
      const attemptTimeoutMs =
        attempt === 1
          ? Math.max(250, Math.floor((remaining - 200) / 2))
          : remaining;
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(attemptTimeoutMs),
      });
      if (!isRetryableSearchStatus(response.status) || attempt === 2) {
        return response;
      }

      const delayMs = getRetryDelayMs(response);
      if (deadline - Date.now() <= delayMs + 250) return response;
      options.onRetry?.({
        provider,
        attempt: 2,
        reason: `http_${response.status}`,
      });
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    } catch (error) {
      lastError = error;
      if (attempt === 2 || deadline - Date.now() <= 450) throw error;
      options.onRetry?.({
        provider,
        attempt: 2,
        reason: "network_or_timeout",
      });
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  throw lastError || new Error(`${provider}_search_failed`);
}

function getPexelsOrientation(aspectRatio?: string) {
  if (!aspectRatio || aspectRatio === "auto") return undefined;
  const [width, height] = aspectRatio.split(":").map(Number);
  if (!width || !height) return undefined;
  if (width === height) return "square";
  return width > height ? "landscape" : "portrait";
}

function getPixabayOrientation(aspectRatio?: string) {
  const orientation = getPexelsOrientation(aspectRatio);
  if (orientation === "landscape") return "horizontal";
  if (orientation === "portrait") return "vertical";
  return "all";
}

function getPixabayMinimumDimensions(aspectRatio?: string) {
  const orientation = getPixabayOrientation(aspectRatio);
  if (orientation === "horizontal") {
    return { minWidth: 1280, minHeight: 720 };
  }
  if (orientation === "vertical") {
    return { minWidth: 720, minHeight: 1280 };
  }
  return { minWidth: 1024, minHeight: 1024 };
}

async function searchPexels(
  query: string,
  aspectRatio?: string,
  options: StockSearchOptions = {},
): Promise<StockImageCandidate[]> {
  const apiKey = process.env.PEXELS_API_KEY;
  if (!apiKey) return [];

  const url = new URL("https://api.pexels.com/v1/search");
  url.searchParams.set("query", query);
  url.searchParams.set("per_page", "3");
  url.searchParams.set("size", "large");
  const orientation = getPexelsOrientation(aspectRatio);
  if (orientation) url.searchParams.set("orientation", orientation);

  const response = await fetchStockSearch(
    "pexels",
    url,
    {
      headers: { Authorization: apiKey },
      next: { revalidate: 86_400 },
    },
    options,
  );
  if (!response.ok) {
    throw new Error(`pexels_search_failed:${response.status}`);
  }

  const payload = (await response.json()) as { photos?: PexelsPhoto[] };
  return (payload.photos || []).flatMap((photo) => {
    const imageUrl =
      photo.src?.large2x || photo.src?.large || photo.src?.original;
    if (!imageUrl) return [];
    return [
      {
        provider: "pexels" as const,
        providerAssetId: String(photo.id),
        providerPageUrl: photo.url,
        providerImageUrl: imageUrl,
        authorName: photo.photographer,
        authorUrl: photo.photographer_url,
        licenseUrl: "https://www.pexels.com/license/",
        width: photo.width,
        height: photo.height,
      },
    ];
  });
}

async function searchPixabay(
  query: string,
  aspectRatio?: string,
  options: StockSearchOptions = {},
): Promise<StockImageCandidate[]> {
  const apiKey = process.env.PIXABAY_API_KEY;
  if (!apiKey) return [];

  const url = new URL("https://pixabay.com/api/");
  url.searchParams.set("key", apiKey);
  url.searchParams.set("q", query);
  url.searchParams.set("image_type", "photo");
  url.searchParams.set("orientation", getPixabayOrientation(aspectRatio));
  url.searchParams.set("safesearch", "true");
  url.searchParams.set("per_page", "3");
  const { minWidth, minHeight } = getPixabayMinimumDimensions(aspectRatio);
  url.searchParams.set("min_width", String(minWidth));
  url.searchParams.set("min_height", String(minHeight));

  const response = await fetchStockSearch(
    "pixabay",
    url,
    { next: { revalidate: 86_400 } },
    options,
  );
  if (!response.ok) {
    throw new Error(`pixabay_search_failed:${response.status}`);
  }

  const payload = (await response.json()) as { hits?: PixabayHit[] };
  return (payload.hits || []).flatMap((hit) => {
    const imageUrl = hit.fullHDURL || hit.largeImageURL;
    if (!imageUrl) return [];
    return [
      {
        provider: "pixabay" as const,
        providerAssetId: String(hit.id),
        providerPageUrl: hit.pageURL,
        providerImageUrl: imageUrl,
        authorName: hit.user,
        authorUrl:
          hit.user && hit.user_id
            ? `https://pixabay.com/users/${encodeURIComponent(
                hit.user.toLowerCase(),
              )}-${hit.user_id}/`
            : undefined,
        licenseUrl: "https://pixabay.com/service/license-summary/",
        width: hit.imageWidth,
        height: hit.imageHeight,
      },
    ];
  });
}

export async function searchStockImageProvider(
  provider: StockImageProvider,
  query: string,
  aspectRatio?: string,
  options: StockSearchOptions = {},
) {
  if (provider === "pexels") {
    return searchPexels(query, aspectRatio, options);
  }
  return searchPixabay(query, aspectRatio, options);
}

export function chooseUnseenCandidate(
  candidates: StockImageCandidate[],
  seenAssetIds: Set<string>,
) {
  const unseen = candidates.filter(
    (candidate) => !seenAssetIds.has(candidate.providerAssetId),
  );
  if (unseen.length === 0) return undefined;

  // Keep quality/relevance near the provider ranking while avoiding the exact
  // same result on a user's repeat submission.
  const topUnseen = unseen.slice(0, 3);
  return topUnseen[Math.floor(Math.random() * topUnseen.length)];
}
