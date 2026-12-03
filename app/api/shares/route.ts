import { createHmac, randomBytes } from "node:crypto";

import { NextRequest, NextResponse } from "next/server";

import {
  countRecentMediaShares,
  insertMediaShare,
} from "@/models/media-share";
import { getTrialDeviceHashFromCurrentRequest } from "@/lib/trial-device";
import { BASE_URL } from "@/lib/seo";
import { getUserUuid } from "@/services/user";
import type { CreateMediaShareInput } from "@/types/media-share";

export const runtime = "nodejs";

const SHARE_RATE_LIMIT_PER_HOUR = 30;
const MAX_URL_LENGTH = 2_048;

function cleanText(value: unknown, maxLength: number) {
  if (typeof value !== "string") return undefined;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  return cleaned ? cleaned.slice(0, maxLength) : undefined;
}

function normalizeMediaUrl(value: unknown) {
  const raw = cleanText(value, MAX_URL_LENGTH);
  if (!raw) return null;

  try {
    const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || BASE_URL;
    const url = new URL(raw, baseUrl);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (process.env.NODE_ENV === "production" && url.protocol !== "https:") {
      return null;
    }
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function createShareId() {
  return randomBytes(9).toString("base64url");
}

function getAnonymousRequestHash(request: NextRequest) {
  const secret =
    process.env.TRIAL_DEVICE_COOKIE_SECRET || process.env.AUTH_SECRET || "";
  const forwardedFor = request.headers.get("x-forwarded-for")?.split(",")[0];
  const ip = request.headers.get("cf-connecting-ip") || forwardedFor?.trim();
  if (!secret || !ip) return undefined;
  return createHmac("sha256", secret)
    .update(`media-share-rate-limit:${ip}`)
    .digest("hex");
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as Partial<CreateMediaShareInput>;
    const mediaType = body.mediaType;
    const mediaUrl = normalizeMediaUrl(body.mediaUrl);
    const previewUrl = body.previewUrl
      ? normalizeMediaUrl(body.previewUrl)
      : undefined;

    if ((mediaType !== "image" && mediaType !== "video") || !mediaUrl) {
      return NextResponse.json(
        { success: false, error: "invalid_share_media" },
        { status: 400 },
      );
    }

    const [userUuid, cookieDeviceHash] = await Promise.all([
      getUserUuid(),
      getTrialDeviceHashFromCurrentRequest(),
    ]);
    const deviceHash = cookieDeviceHash || getAnonymousRequestHash(request);
    const recentShareCount = await countRecentMediaShares({
      userUuid: userUuid || undefined,
      deviceHash,
      since: new Date(Date.now() - 60 * 60 * 1_000).toISOString(),
    });

    if (recentShareCount >= SHARE_RATE_LIMIT_PER_HOUR) {
      return NextResponse.json(
        { success: false, error: "share_rate_limited" },
        { status: 429 },
      );
    }

    const share = await insertMediaShare({
      share_id: createShareId(),
      creator_user_uuid: userUuid || null,
      creator_device_hash: deviceHash || null,
      media_type: mediaType,
      media_url: mediaUrl,
      preview_url: previewUrl || null,
      model_id: cleanText(body.modelId, 100) || null,
      model_label: cleanText(body.modelLabel, 120) || null,
      aspect_ratio: cleanText(body.aspectRatio, 20) || null,
      source: cleanText(body.source, 100) || "unknown",
      prompt_visible: false,
      prompt: null,
      status: "active",
    });

    const origin = new URL(
      process.env.NEXT_PUBLIC_BASE_URL || request.nextUrl.origin || BASE_URL,
    ).origin;
    const shareAttribution = new URLSearchParams({
      utm_source: "user_share",
      utm_medium: "referral",
      utm_campaign: "shared_creation",
      utm_content: share.share_id,
      share: share.share_id,
    });

    return NextResponse.json({
      success: true,
      data: {
        shareId: share.share_id,
        shareUrl: `${origin}/s/${share.share_id}?${shareAttribution.toString()}`,
      },
    });
  } catch (error) {
    console.error("[media-share] create failed", error);
    return NextResponse.json(
      { success: false, error: "share_create_failed" },
      { status: 500 },
    );
  }
}
