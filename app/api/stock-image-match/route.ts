import { generationCountryFromHeaders, requiresRegionalImageModeration, videoBrowserSignalsFromHeaders } from "@/lib/generation-content-safety";
import { NextRequest, NextResponse } from "next/server";
import { getUserCredits } from "@/services/credit";
import { getUserInfo, getUserUuid } from "@/services/user";
import { getUuid } from "@/lib/hash";
import { newStorage } from "@/lib/storage";
import {
  getStockImageProviders,
  hashStockPrompt,
  isStockImageFallbackEnabled,
  isStockImagePilotCountry,
  isStockSearchEligible,
  normalizeStockSearchQuery,
} from "@/lib/stock-image-policy";
import {
  getStockImageAttribution,
  isStockImageDeliveryAllowed,
} from "@/lib/stock-image-license";
import {
  getStockImageErrorCode,
  hashStockImageUser,
  logStockImageEvent,
} from "@/lib/stock-image-observability";
import {
  chooseUnseenCandidate,
  searchStockImageProvider,
} from "@/lib/stock-image-providers";
import {
  getSeenStockAssetIds,
  getStockImageMatch,
  insertStockImageMatch,
} from "@/models/stock-image";
import type {
  StockImageCandidate,
  StockImageClientResult,
  StockImageMatch,
} from "@/types/stock-image";

const MAX_STORED_IMAGE_BYTES = 20 * 1024 * 1024;
const DEFAULT_BUDGET_MS = 9_000;

function getBudgetMs() {
  const raw = process.env.STOCK_IMAGE_FALLBACK_BUDGET_MS;
  if (!raw?.trim()) return DEFAULT_BUDGET_MS;
  const configured = Number(raw);
  return Number.isFinite(configured)
    ? Math.max(6_000, Math.min(configured, 9_000))
    : DEFAULT_BUDGET_MS;
}

function getImageExtension(contentType: string) {
  if (contentType.includes("webp")) return "webp";
  if (contentType.includes("png")) return "png";
  return "jpg";
}

async function createIdempotentMatchUuid(
  userUuid: string,
  clientRequestId?: string,
) {
  if (!clientRequestId) return getUuid();
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${userUuid}:${clientRequestId}`),
  );
  const hex = Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function resultFromStoredMatch(
  stored: NonNullable<Awaited<ReturnType<typeof getStockImageMatch>>>,
): StockImageClientResult | undefined {
  const metadata = stored.source_metadata;
  if (!stored.generated_image_url || !metadata?.provider) return undefined;
  return {
    match_id: stored.uuid,
    image_url: stored.generated_image_url,
    provider: metadata.provider,
    width: metadata.source_width,
    height: metadata.source_height,
  };
}

async function mirrorCandidate(
  candidate: StockImageCandidate,
  userUuid: string,
  matchUuid: string,
  deadline: number,
) {
  const remainingBeforeDownload = deadline - Date.now();
  if (remainingBeforeDownload < 750) throw new Error("fallback_budget_exhausted");

  const response = await fetch(candidate.providerImageUrl, {
    signal: AbortSignal.timeout(
      Math.max(250, Math.min(1_500, remainingBeforeDownload - 500)),
    ),
  });
  if (!response.ok) {
    throw new Error(`stock_image_download_failed:${response.status}`);
  }

  const contentType = response.headers.get("content-type") || "image/jpeg";
  if (!contentType.startsWith("image/")) {
    throw new Error("stock_image_invalid_content_type");
  }

  const body = await response.arrayBuffer();
  if (body.byteLength === 0 || body.byteLength > MAX_STORED_IMAGE_BYTES) {
    throw new Error("stock_image_invalid_size");
  }

  const remainingBeforeUpload = deadline - Date.now();
  if (remainingBeforeUpload < 500) throw new Error("fallback_budget_exhausted");
  const key = `stock-images/${candidate.provider}/${userUuid}/${matchUuid}.${getImageExtension(
    contentType,
  )}`;
  const uploaded = await newStorage().uploadFile({
    body,
    key,
    contentType,
    disposition: "inline",
    timeoutMs: remainingBeforeUpload,
    maxAttempts: 1,
  });
  if (!uploaded.url) throw new Error("stock_image_storage_failed");
  return { url: uploaded.url, key };
}

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const deadline = startedAt + getBudgetMs();
  const requestId = getUuid();
  let userRef = "anonymous";
  const noMatch = (reason: string) => {
    logStockImageEvent("info", "not_matched", {
      request_id: requestId,
      user_ref: userRef,
      reason,
      elapsed_ms: Date.now() - startedAt,
    });
    return NextResponse.json({ success: true, matched: false, reason });
  };

  try {
    if (requiresRegionalImageModeration(generationCountryFromHeaders(request.headers), videoBrowserSignalsFromHeaders(request.headers))) return noMatch("review_required");
    if (!isStockImageFallbackEnabled()) return noMatch("disabled");

    const userUuid = await getUserUuid();
    if (!userUuid) {
      return NextResponse.json(
        { success: false, error: "authentication_required" },
        { status: 401 },
      );
    }
    userRef = await hashStockImageUser(userUuid);

    const user = await getUserInfo();
    const countryCode = (
      request.headers.get("cf-ipcountry") ||
      user?.country_code ||
      ""
    ).toUpperCase();
    if (!isStockImagePilotCountry(countryCode)) {
      return noMatch("country_not_enabled");
    }

    const credits = await getUserCredits(userUuid);
    if (credits.is_recharged) return noMatch("paid_user");

    const body = (await request.json()) as {
      prompt?: unknown;
      mode?: unknown;
      aspect_ratio?: unknown;
      client_request_id?: unknown;
    };
    if (body.mode !== "t2i") return noMatch("mode_not_supported");
    if (typeof body.prompt !== "string" || !isStockSearchEligible(body.prompt)) {
      return noMatch("prompt_not_eligible");
    }

    const clientRequestId =
      typeof body.client_request_id === "string" &&
      /^[a-zA-Z0-9_-]{8,100}$/.test(body.client_request_id)
        ? body.client_request_id
        : undefined;
    const matchUuid = await createIdempotentMatchUuid(
      userUuid,
      clientRequestId,
    );
    if (clientRequestId) {
      const existing = await getStockImageMatch(matchUuid, userUuid);
      const existingResult = existing && resultFromStoredMatch(existing);
      if (existingResult) {
        logStockImageEvent("info", "idempotent_hit", {
          request_id: requestId,
          user_ref: userRef,
          provider: existingResult.provider,
          elapsed_ms: Date.now() - startedAt,
        });
        return NextResponse.json({
          success: true,
          matched: true,
          data: existingResult,
        });
      }
    }

    const searchQuery = normalizeStockSearchQuery(body.prompt);
    if (!searchQuery) return noMatch("empty_search_query");

    const aspectRatio =
      typeof body.aspect_ratio === "string"
        ? body.aspect_ratio.slice(0, 20)
        : "auto";
    let selected: StockImageCandidate | undefined;

    for (const provider of getStockImageProviders()) {
      if (!isStockImageDeliveryAllowed(provider)) {
        logStockImageEvent("info", "provider_skipped", {
          request_id: requestId,
          user_ref: userRef,
          provider,
          reason: "standalone_delivery_not_enabled",
        });
        continue;
      }
      const remaining = deadline - Date.now();
      if (remaining < 3_000) break;
      try {
        const [candidates, seenAssetIds] = await Promise.all([
          searchStockImageProvider(
            provider,
            searchQuery,
            aspectRatio,
            {
              timeoutMs: Math.min(3_000, remaining - 2_500),
              onRetry: ({ attempt, reason }) => {
                logStockImageEvent("warn", "provider_retry", {
                  request_id: requestId,
                  user_ref: userRef,
                  provider,
                  attempt,
                  reason,
                  elapsed_ms: Date.now() - startedAt,
                });
              },
            },
          ),
          getSeenStockAssetIds(userUuid, provider),
        ]);
        selected = chooseUnseenCandidate(candidates, seenAssetIds);
        if (selected) break;
      } catch (error) {
        logStockImageEvent("warn", "provider_failed", {
          request_id: requestId,
          user_ref: userRef,
          provider,
          error_code: getStockImageErrorCode(error),
          elapsed_ms: Date.now() - startedAt,
        });
      }
    }

    if (!selected) return noMatch("no_provider_match");

    const attribution = getStockImageAttribution(selected);
    const mirrored = await mirrorCandidate(
      selected,
      userUuid,
      matchUuid,
      deadline,
    );
    const now = new Date().toISOString();
    const match: StockImageMatch = {
      uuid: matchUuid,
      user_uuid: userUuid,
      country_code: countryCode,
      provider: selected.provider,
      provider_asset_id: selected.providerAssetId,
      provider_page_url: selected.providerPageUrl,
      provider_image_url: selected.providerImageUrl,
      stored_image_url: mirrored.url,
      author_name: selected.authorName,
      author_url: selected.authorUrl,
      license_url: selected.licenseUrl,
      prompt_hash: await hashStockPrompt(body.prompt),
      search_query: searchQuery,
      aspect_ratio: aspectRatio,
      source_width: selected.width,
      source_height: selected.height,
      rights_status: "provider_api_license",
      authorization_note: `Selected through the official ${selected.provider} API; source, attribution and license metadata retained.`,
      attribution_text: attribution.text,
      attribution_url: attribution.url,
      attribution_required: attribution.required,
      standalone_delivery_allowed: attribution.standaloneDeliveryAllowed,
      request_id: requestId,
      client_request_id: clientRequestId,
      created_at: now,
      updated_at: now,
    };

    try {
      await insertStockImageMatch(match);
    } catch (error) {
      const existing = await getStockImageMatch(matchUuid, userUuid).catch(
        () => null,
      );
      const existingResult = existing && resultFromStoredMatch(existing);
      if (existingResult) {
        return NextResponse.json({
          success: true,
          matched: true,
          data: existingResult,
        });
      }

      const isConflict =
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "23505";
      if (!isConflict) {
        await newStorage().deleteFile({ key: mirrored.key }).catch(
          (cleanupError) => {
            logStockImageEvent("error", "orphan_cleanup_failed", {
              request_id: requestId,
              user_ref: userRef,
              provider: selected?.provider,
              error_code: getStockImageErrorCode(cleanupError),
            });
          },
        );
      }
      throw error;
    }

    const result: StockImageClientResult = {
      match_id: matchUuid,
      image_url: mirrored.url,
      provider: selected.provider,
      width: selected.width,
      height: selected.height,
    };
    logStockImageEvent("info", "matched", {
      request_id: requestId,
      user_ref: userRef,
      provider: selected.provider,
      country: countryCode,
      elapsed_ms: Date.now() - startedAt,
    });
    return NextResponse.json({ success: true, matched: true, data: result });
  } catch (error) {
    // This experiment must never make the existing image generator unavailable.
    logStockImageEvent("error", "fallback_failed", {
      request_id: requestId,
      user_ref: userRef,
      error_code: getStockImageErrorCode(error),
      elapsed_ms: Date.now() - startedAt,
    });
    return noMatch("fallback_error");
  }
}
