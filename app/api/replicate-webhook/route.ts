
import { NextRequest, NextResponse } from "next/server";
import { newStorage } from "@/lib/storage";
import { getUuid } from "@/lib/hash";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    console.log("Webhook received:", body);

    // 检查是否是完成状态
    if (body.status !== "succeeded") {
      console.log("Prediction not completed yet:", body.status);
      return NextResponse.json({ success: true });
    }

    // 获取生成的图片URL
    const generatedImageUrl = body.output;
    if (!generatedImageUrl) {
      console.error("No output URL in webhook");
      return NextResponse.json({ success: false, error: "no_output_url" });
    }

    // 下载生成的图片
    const response = await fetch(generatedImageUrl);
    if (!response.ok) {
      throw new Error("Failed to fetch generated image");
    }

    const imageBuffer = await response.arrayBuffer();

    // 上传到存储服务
    const storage = newStorage();
    const imageKey = `generated-images/webhook/${getUuid()}.jpg`;

    const uploadResult = await storage.uploadFile({
      body: imageBuffer,
      key: imageKey,
      contentType: "image/jpeg",
    });

    if (!uploadResult?.url) {
      throw new Error("Image upload failed");
    }

    console.log("Image processed and uploaded:", uploadResult.url);

    return NextResponse.json({
      success: true,
      uploaded_url: uploadResult.url
    });

  } catch (error) {
    console.error("Webhook processing error:", error);
    return NextResponse.json(
      { success: false, error: "webhook_processing_failed" },
      { status: 500 }
    );
  }
}
