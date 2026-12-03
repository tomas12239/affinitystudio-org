import { NextRequest, NextResponse } from "next/server";
import { consumeFreeVideoDailyLimit } from "@/lib/free-tool-daily-limit";
import { generationCountryFromHeaders, moderateGenerationPrompt, videoBrowserSignalsFromHeaders } from "@/lib/generation-content-safety";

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
    const body = await req.json().catch(() => null);
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim() : "";
    if (!prompt) {
      return NextResponse.json({ success: false, error: "prompt_required" }, { status: 400 });
    }
    const safety = moderateGenerationPrompt(prompt, "video", generationCountryFromHeaders(req.headers),
      videoBrowserSignalsFromHeaders(req.headers));
    if (!safety.allowed) {
      return NextResponse.json({ success: false, error: safety.error }, { status: 400 });
    }
    const result = await consumeFreeVideoDailyLimit(getClientIp(req));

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
    console.error("[free-video-limit]", error);
    return NextResponse.json(
      { success: false, error: "limit_check_failed" },
      { status: 503 }
    );
  }
}
