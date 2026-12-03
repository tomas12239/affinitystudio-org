import { randomUUID } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";

import { sendFeishuRedditReview } from "@/lib/feishu-reddit-review";
import {
  normalizeCreationShareUrl,
  normalizeRedditPostUrl,
} from "@/lib/reddit-reward-review";
import { BASE_URL } from "@/lib/seo";
import { getUserInfo } from "@/services/user";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_SUBMISSIONS_PER_WINDOW = 5;
const SUBMISSION_WINDOW_MS = 10 * 60 * 1_000;

type RateLimitRecord = { count: number; expiresAt: number };

function getRateLimitStore() {
  const globalStore = globalThis as typeof globalThis & {
    __redditRewardReviewRateLimit?: Map<string, RateLimitRecord>;
  };
  if (!globalStore.__redditRewardReviewRateLimit) {
    globalStore.__redditRewardReviewRateLimit = new Map();
  }
  return globalStore.__redditRewardReviewRateLimit;
}

function isRateLimited(userUuid: string, now = Date.now()) {
  const store = getRateLimitStore();
  const record = store.get(userUuid);
  if (!record || record.expiresAt <= now) {
    if (record) store.delete(userUuid);
    return false;
  }
  return record.count >= MAX_SUBMISSIONS_PER_WINDOW;
}

function recordSubmission(userUuid: string, now = Date.now()) {
  const store = getRateLimitStore();
  const record = store.get(userUuid);
  if (!record || record.expiresAt <= now) {
    store.set(userUuid, { count: 1, expiresAt: now + SUBMISSION_WINDOW_MS });
    return;
  }
  store.set(userUuid, { ...record, count: record.count + 1 });
}

function cleanText(value: unknown, maxLength: number) {
  if (typeof value !== "string") return undefined;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return cleaned ? cleaned.slice(0, maxLength) : undefined;
}

export async function POST(request: NextRequest) {
  try {
    const user = await getUserInfo();
    if (!user?.uuid || !user.email) {
      return NextResponse.json(
        { success: false, error: "authentication_required" },
        { status: 401 },
      );
    }

    if (isRateLimited(user.uuid)) {
      return NextResponse.json(
        { success: false, error: "submission_rate_limited" },
        { status: 429 },
      );
    }

    const body = (await request.json()) as Record<string, unknown>;
    const expectedOrigin = new URL(
      process.env.NEXT_PUBLIC_BASE_URL || request.nextUrl.origin || BASE_URL,
    ).origin;
    const redditUrl = normalizeRedditPostUrl(body.redditUrl);
    const shareUrl = normalizeCreationShareUrl(body.shareUrl, expectedOrigin);
    const mediaType = body.mediaType;

    if (
      !redditUrl ||
      !shareUrl ||
      (mediaType !== "image" && mediaType !== "video")
    ) {
      return NextResponse.json(
        { success: false, error: "invalid_submission" },
        { status: 400 },
      );
    }

    const reviewId = randomUUID();
    await sendFeishuRedditReview({
      reviewId,
      userUuid: user.uuid,
      userEmail: user.email,
      redditUrl,
      shareUrl,
      mediaType,
      modelLabel: cleanText(body.modelLabel, 120),
      source: cleanText(body.source, 100),
      submittedAt: new Date().toISOString(),
    });
    recordSubmission(user.uuid);

    return NextResponse.json({
      success: true,
      data: { reviewId, status: "pending" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    if (message === "feishu_webhook_not_configured") {
      console.error("[reddit-reward-review] Feishu webhook is not configured");
      return NextResponse.json(
        { success: false, error: "review_service_unavailable" },
        { status: 503 },
      );
    }
    console.error("[reddit-reward-review] submission failed", message);
    return NextResponse.json(
      { success: false, error: "review_submission_failed" },
      { status: 502 },
    );
  }
}
