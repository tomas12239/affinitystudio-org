import { NextRequest, NextResponse } from "next/server";

import {
  checkFreeMusicDailyLimit,
  consumeFreeMusicDailyLimit,
} from "@/lib/free-tool-daily-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function getClientIp(req: NextRequest): string {
  const cloudflareIp = req.headers.get("cf-connecting-ip")?.trim();
  if (cloudflareIp) return cloudflareIp;

  const forwardedIp = req.headers
    .get("x-forwarded-for")
    ?.split(",")[0]
    ?.trim();
  if (forwardedIp) return forwardedIp;

  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      action?: "check" | "consume";
    };
    const ip = getClientIp(req);
    const result =
      body.action === "consume"
        ? await consumeFreeMusicDailyLimit(ip)
        : await checkFreeMusicDailyLimit(ip);

    if (!result.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: "daily_limit_exceeded",
          limit: result.limit,
          remaining: result.remaining,
        },
        { status: 429 }
      );
    }

    return NextResponse.json({
      success: true,
      limit: result.limit,
      remaining: result.remaining,
    });
  } catch (error) {
    console.error("[free-music-limit]", error);
    return NextResponse.json(
      { success: false, error: "limit_check_failed" },
      { status: 503 }
    );
  }
}
