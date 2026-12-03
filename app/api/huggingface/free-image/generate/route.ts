import { generateReviewedFreeImage } from "@/lib/free-image-reviewed";
import { NextRequest, NextResponse } from "next/server";
import { generationCountryFromHeaders, requiresRegionalImageModeration, imageSafetyErrorForClient, moderateGenerationPrompt, videoBrowserSignalsFromHeaders } from "@/lib/generation-content-safety";
import {
  generateConnectedHfImage,
  getHfImageErrorCode,
  isConnectedFreeImageAspectRatio,
  isConnectedFreeImageMode,
  isConnectedFreeImageModelId,
} from "@/lib/huggingface-free-image";
import {
  clearHfSessionCookie,
  getValidHfSession,
  setHfSessionCookie,
} from "@/lib/huggingface-oauth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export async function POST(request: NextRequest) {
  if (requiresRegionalImageModeration(generationCountryFromHeaders(request.headers), videoBrowserSignalsFromHeaders(request.headers))) return generateReviewedFreeImage(request);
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
    const mode = String(formData.get("mode") || "");
    const imageValue = formData.get("image");
    const image = imageValue instanceof File && imageValue.size > 0 ? imageValue : null;

    if (!prompt || prompt.length > 900) {
      return NextResponse.json({ success: false, error: "invalid_prompt" }, { status: 400 });
    }
    const safety = moderateGenerationPrompt(prompt, "image", generationCountryFromHeaders(request.headers),
      videoBrowserSignalsFromHeaders(request.headers));
    if (!safety.allowed) {
      return NextResponse.json({ success: false, error: imageSafetyErrorForClient(safety.error), moderation_error: safety.error }, { status: 400 });
    }
    if (!isConnectedFreeImageModelId(modelId)) {
      return NextResponse.json({ success: false, error: "invalid_model" }, { status: 400 });
    }
    if (!isConnectedFreeImageAspectRatio(aspectRatio)) {
      return NextResponse.json({ success: false, error: "invalid_aspect_ratio" }, { status: 400 });
    }
    if (!isConnectedFreeImageMode(mode)) {
      return NextResponse.json({ success: false, error: "invalid_mode" }, { status: 400 });
    }
    if (mode === "image-editor" && !image) {
      return NextResponse.json({ success: false, error: "image_required" }, { status: 400 });
    }
    if (image && (image.size > MAX_IMAGE_BYTES || !ALLOWED_IMAGE_TYPES.has(image.type))) {
      return NextResponse.json({ success: false, error: "invalid_image" }, { status: 400 });
    }

    const result = await generateConnectedHfImage({
      mode,
      modelId,
      prompt,
      aspectRatio,
      image,
      accessToken: session.accessToken,
    });
    const response = NextResponse.json({ success: true, ...result });
    if (refreshed) await setHfSessionCookie(request, response, session);
    return response;
  } catch (error) {
    const errorCode = getHfImageErrorCode(error);
    console.error("[hf-free-image-generate]", { errorCode });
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
