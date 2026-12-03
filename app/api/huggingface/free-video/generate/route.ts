import { NextRequest, NextResponse } from "next/server";
import {
  generateConnectedHfVideo,
  getHfGenerationErrorCode,
  isConnectedFreeVideoAspectRatio,
  isConnectedFreeVideoModelId,
} from "@/lib/huggingface-free-video";
import {
  clearHfSessionCookie,
  getValidHfSession,
  setHfSessionCookie,
} from "@/lib/huggingface-oauth";
import { generationCountryFromHeaders, moderateGenerationPrompt, videoBrowserSignalsFromHeaders } from "@/lib/generation-content-safety";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export async function POST(request: NextRequest) {
  const { session, refreshed } = await getValidHfSession(request);
  if (!session) {
    const response = NextResponse.json(
      { success: false, error: "hf_connection_expired" },
      { status: 401 },
    );
    clearHfSessionCookie(response);
    return response;
  }

  try {
    const formData = await request.formData();
    const prompt = String(formData.get("prompt") || "").trim();
    const modelId = String(formData.get("modelId") || "");
    const aspectRatio = String(formData.get("aspectRatio") || "");
    const imageValue = formData.get("image");
    const image = imageValue instanceof File && imageValue.size > 0 ? imageValue : null;

    if (!prompt || prompt.length > 900) {
      return NextResponse.json(
        { success: false, error: "invalid_prompt" },
        { status: 400 },
      );
    }
    const promptModeration = moderateGenerationPrompt(prompt, "video", generationCountryFromHeaders(request.headers),
      videoBrowserSignalsFromHeaders(request.headers));
    if (!promptModeration.allowed) {
      return NextResponse.json(
        { success: false, error: promptModeration.error },
        { status: 400 },
      );
    }
    if (!isConnectedFreeVideoModelId(modelId)) {
      return NextResponse.json(
        { success: false, error: "invalid_model" },
        { status: 400 },
      );
    }
    if (!isConnectedFreeVideoAspectRatio(aspectRatio)) {
      return NextResponse.json(
        { success: false, error: "invalid_aspect_ratio" },
        { status: 400 },
      );
    }
    if (
      image &&
      (image.size > MAX_IMAGE_BYTES || !ALLOWED_IMAGE_TYPES.has(image.type))
    ) {
      return NextResponse.json(
        { success: false, error: "invalid_image" },
        { status: 400 },
      );
    }

    const result = await generateConnectedHfVideo({
      modelId,
      prompt,
      image,
      aspectRatio,
      accessToken: session.accessToken,
    });
    const response = NextResponse.json({ success: true, ...result });
    if (refreshed) await setHfSessionCookie(request, response, session);
    return response;
  } catch (error) {
    const errorCode = getHfGenerationErrorCode(error);
    console.error("[hf-free-video-generate]", { errorCode });
    const response = NextResponse.json(
      { success: false, error: errorCode },
      { status: errorCode === "hf_connection_expired" ? 401 : 502 },
    );
    if (errorCode === "hf_connection_expired") {
      clearHfSessionCookie(response);
    } else if (refreshed) {
      await setHfSessionCookie(request, response, session);
    }
    return response;
  }
}
