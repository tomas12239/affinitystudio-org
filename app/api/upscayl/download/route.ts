import { NextRequest, NextResponse } from "next/server";

import {
  findImageGenerationByUuid,
  ImageGenerationStatus,
  updateImageGeneration,
} from "@/models/image-generation";
import { getUserUuid } from "@/services/user";
import {
  UPSCAYL_MODEL,
  UPSCAYL_PROVIDER,
} from "@/lib/upscayl-provider";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const userUuid = await getUserUuid();
  if (!userUuid) {
    return NextResponse.json(
      { success: false, error: "authentication_required" },
      { status: 401 },
    );
  }

  try {
    const body = await req.json();
    const generationId =
      typeof body.generation_id === "string" ? body.generation_id : "";
    const record = generationId
      ? await findImageGenerationByUuid(generationId)
      : undefined;

    if (!record) {
      return NextResponse.json(
        { success: false, error: "generation_not_found" },
        { status: 404 },
      );
    }
    if (record.user_uuid !== userUuid) {
      return NextResponse.json(
        { success: false, error: "forbidden" },
        { status: 403 },
      );
    }
    if (
      !([UPSCAYL_PROVIDER, "runware"].includes(record.actual_provider || "") || (record.actual_provider === "gatehub" && record.request_params?.hubModel === "phototea-upscayl")) ||
      record.model !== UPSCAYL_MODEL ||
      record.status !== ImageGenerationStatus.Completed
    ) {
      return NextResponse.json(
        { success: false, error: "invalid_generation_type" },
        { status: 400 },
      );
    }

    if (!record.downloaded_at) {
      await updateImageGeneration(record.uuid, {
        downloaded_at: new Date().toISOString(),
      });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[Upscayl] download tracking failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { success: false, error: "download_tracking_failed" },
      { status: 500 },
    );
  }
}
