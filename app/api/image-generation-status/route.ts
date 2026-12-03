import { NextRequest, NextResponse } from "next/server";

import {
  findImageGenerationByUuid,
} from "@/models/image-generation";
import {
  imageGenerationStatusView,
  syncImageGenerationStatus,
} from "@/lib/image-generation-status";
import { getUserUuid } from "@/services/user";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const requestId = crypto.randomUUID();
  let userUuid = "";
  let generationId = "";
  try {
    userUuid = (await getUserUuid()) || "";
    if (!userUuid) {
      return NextResponse.json(
        { success: false, error: "authentication_required" },
        { status: 401 }
      );
    }

    generationId =
      new URL(req.url).searchParams.get("generation_id") || "";
    if (!generationId) {
      return NextResponse.json(
        { success: false, error: "missing_generation_id" },
        { status: 400 }
      );
    }

    const record = await findImageGenerationByUuid(generationId);
    if (!record) {
      return NextResponse.json(
        { success: false, error: "record_not_found" },
        { status: 404 }
      );
    }
    if (record.user_uuid !== userUuid) {
      return NextResponse.json(
        { success: false, error: "forbidden" },
        { status: 403 }
      );
    }

    const synced = await syncImageGenerationStatus(record);
    console.info("[ImageGenerationStatus]", {
      event: "status_returned",
      requestId,
      userUuid,
      generationId,
      status: synced.status,
      provider: synced.provider,
      actualProvider: synced.actual_provider || synced.provider,
      attemptNo: synced.active_attempt_no || 1,
      fallbackStatus: synced.fallback_status || "none",
    });
    return NextResponse.json({
      success: true,
      data: imageGenerationStatusView(synced),
    });
  } catch (error) {
    console.error("[ImageGenerationStatus]", {
      event: "status_failed",
      requestId,
      userUuid: userUuid || undefined,
      generationId: generationId || undefined,
      errorCode: "status_query_failed",
    });
    return NextResponse.json(
      { success: false, error: "query_failed" },
      { status: 500 }
    );
  }
}
