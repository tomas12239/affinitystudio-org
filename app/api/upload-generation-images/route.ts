import { NextRequest, NextResponse } from "next/server";
import { prepareGenerationInputUrls } from "@/lib/image-generation-assets";
import { getUserUuid } from "@/services/user";

const MAX_IMAGE_COUNT = 10;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const DATA_IMAGE_PATTERN = /^data:image\/(?:png|jpe?g|webp);base64,/i;

function estimateBase64Bytes(dataUrl: string) {
  const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export async function POST(req: NextRequest) {
  try {
    const userUuid = await getUserUuid();
    if (!userUuid) {
      return NextResponse.json(
        { success: false, error: "authentication_required" },
        { status: 401 }
      );
    }

    const { imageUrls } = await req.json();
    if (
      !Array.isArray(imageUrls) ||
      imageUrls.length === 0 ||
      imageUrls.length > MAX_IMAGE_COUNT
    ) {
      return NextResponse.json(
        { success: false, error: "invalid_image_count" },
        { status: 400 }
      );
    }

    const validImages = imageUrls.every(
      (image): image is string =>
        typeof image === "string" &&
        DATA_IMAGE_PATTERN.test(image) &&
        estimateBase64Bytes(image) <= MAX_IMAGE_BYTES
    );
    if (!validImages) {
      return NextResponse.json(
        { success: false, error: "invalid_image_data" },
        { status: 400 }
      );
    }

    const publicUrls = await prepareGenerationInputUrls({
      urls: imageUrls,
      userUuid,
      prefix: "generation-inputs",
    });
    if (publicUrls.length !== imageUrls.length) {
      return NextResponse.json(
        { success: false, error: "upload_failed" },
        { status: 502 }
      );
    }

    console.info("[generation-input-upload] completed", {
      user_uuid: userUuid,
      image_count: publicUrls.length,
    });
    return NextResponse.json({ success: true, image_urls: publicUrls });
  } catch (error) {
    console.error("[generation-input-upload] failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { success: false, error: "upload_failed" },
      { status: 502 }
    );
  }
}
