import { NextRequest, NextResponse } from "next/server";
import { getUuid } from "@/lib/hash";
import { getUserUuid } from "@/services/user";
import { markStockImageDownloaded } from "@/models/stock-image";
import {
  getStockImageErrorCode,
  hashStockImageUser,
  logStockImageEvent,
} from "@/lib/stock-image-observability";

export async function POST(request: NextRequest) {
  const startedAt = Date.now();
  const requestId = getUuid();
  let userRef = "anonymous";
  try {
    const userUuid = await getUserUuid();
    if (!userUuid) {
      return NextResponse.json(
        { success: false, error: "authentication_required" },
        { status: 401 },
      );
    }
    userRef = await hashStockImageUser(userUuid);

    const body = (await request.json()) as { match_id?: unknown };
    if (
      typeof body.match_id !== "string" ||
      body.match_id.length < 10 ||
      body.match_id.length > 100
    ) {
      return NextResponse.json(
        { success: false, error: "invalid_match_id" },
        { status: 400 },
      );
    }

    const updated = await markStockImageDownloaded(
      body.match_id,
      userUuid,
    );
    if (!updated) {
      logStockImageEvent("warn", "download_match_not_found", {
        request_id: requestId,
        user_ref: userRef,
        elapsed_ms: Date.now() - startedAt,
      });
      return NextResponse.json(
        { success: false, error: "match_not_found" },
        { status: 404 },
      );
    }

    logStockImageEvent("info", "download_tracked", {
      request_id: requestId,
      user_ref: userRef,
      elapsed_ms: Date.now() - startedAt,
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    logStockImageEvent("error", "download_tracking_failed", {
      request_id: requestId,
      user_ref: userRef,
      error_code: getStockImageErrorCode(error),
      elapsed_ms: Date.now() - startedAt,
    });
    return NextResponse.json(
      { success: false, error: "download_tracking_failed" },
      { status: 500 },
    );
  }
}
