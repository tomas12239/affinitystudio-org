import { tryDirectImageHub } from "@/lib/image-hub-direct";
import { submittedTaskId } from '@/lib/generation-submission-context';
import { withContentModeration } from "@/lib/content-moderation";
import { moderatedTaskId } from '@/lib/moderation-context';
import { applyGenerationWait } from "@/lib/regional-delay";
import { NextRequest, NextResponse } from "next/server";
import { getUserUuid } from "@/services/user";
import {
  getUserCredits,
  reserveGenerationCredits,
  increaseCredits,
  CreditsTransType,
  CreditsAmount,
} from "@/services/credit";
import { respErr } from "@/lib/resp";
import { insertImageGeneration, updateImageGeneration, ImageGenerationStatus } from "@/models/image-generation";
import { findImageGenerationBatchByUuid } from "@/models/image-generation-batch";
import { getUuid } from "@/lib/hash";
import { newStorage, base64ToArrayBuffer } from "@/lib/storage";
import { getOneYearLaterTimestr } from "@/lib/time";
import {
  generationCountryFromHeaders,
  imageSafetyErrorForClient,
  moderateGenerationPrompt,
  videoBrowserSignalsFromHeaders,
} from "@/lib/generation-content-safety";
import {
  GRSAI_PRIMARY_IMAGE_MODEL,
  KIE_NANO_BANANA_EDIT_MODEL,
  KIE_NANO_BANANA_MODEL,
} from "@/lib/image-provider-adapters";
import { buildSignedKieImageWebhookUrl } from "@/services/kie-image-webhook-signing";


// Rate limiting - simple in-memory counter
const DAILY_LIMIT = 10;
const KIE_MAX_IMAGE_COUNT = 10;
const KIE_MAX_PROMPT_LENGTH = 1000;
const IMAGE_STYLE_PROMPTS: Record<string, string> = {
  design:
    "contemporary graphic design, clean geometry, disciplined layout and bold visual hierarchy",
  "game-art-2d":
    "polished 2D game art, colorful illustrated world, readable silhouettes and layered environment detail",
  "animation-3d":
    "premium 3D animated-film style, expressive character design, dimensional materials and soft cinematic lighting",
  photography:
    "photorealistic professional photography, natural light, realistic materials and fine detail",
  abstract:
    "abstract visual art, bold geometry, expressive texture, layered forms and confident color relationships",
  cinematic:
    "cinematic visual style, dramatic lighting, filmic color grading and atmospheric depth",
  "aerial-photography":
    "aerial photography, dramatic top-down viewpoint, clear landscape geometry and realistic environmental detail",
  realistic:
    "highly realistic visual treatment, natural proportions, lifelike surface detail and believable lighting",
  "african-bead-art":
    "intricate African bead artwork, richly patterned bead mosaic, tactile handmade detail and vibrant color",
  anime:
    "high-quality anime style, expressive design, clean linework and polished cel shading",
  "art-nouveau":
    "Art Nouveau illustration, elegant flowing curves, ornamental botanicals and refined decorative framing",
  comic:
    "graphic comic-book style, dynamic framing, confident ink lines and bold controlled color",
  "spray-paint":
    "expressive spray-paint art, urban wall texture, visible overspray, energetic marks and vivid color",
  cyberpunk:
    "cyberpunk aesthetic, neon city light, futuristic technology, deep contrast and atmospheric haze",
  "album-cover":
    "iconic album-cover art direction, singular visual metaphor, balanced square composition and distinctive music identity",
  "vintage-tattoo":
    "vintage tattoo flash style, bold traditional outlines, aged paper texture and restrained classic color",
  "pixel-art":
    "crisp pixel art, limited retro palette, deliberate pixel clusters and clean hard edges",
  // Legacy IDs remain accepted for saved drafts created before the style picker refresh.
  "three-d":
    "premium 3D render, dimensional materials, soft global illumination and refined depth",
  illustration:
    "editorial illustration, confident shapes, expressive color and intentional composition",
  watercolor:
    "watercolor painting, natural pigment blooms, subtle paper texture and organic soft edges",
  editorial:
    "high-end editorial art direction, refined composition, sophisticated color and magazine polish",
};
const requestCounts = new Map<string, { count: number; date: string }>();

function getRateLimitKey(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  const ip = forwarded ? forwarded.split(",")[0] : "unknown";
  return ip;
}

function checkRateLimit(key: string): boolean {
  const today = new Date().toISOString().split("T")[0];
  const existing = requestCounts.get(key);
  
  if (!existing || existing.date !== today) {
    requestCounts.set(key, { count: 1, date: today });
    return true;
  }
  
  if (existing.count >= DAILY_LIMIT) {
    return false;
  }
  
  existing.count++;
  return true;
}

async function generateWithoutModeration(req: NextRequest) {
  try {
    // 🔐 1. 认证检查：必须登录/提供有效 API Key
    console.log("[/api/generate] 🔐 [安全] 开始认证检查...");
    const user_uuid = await getUserUuid();

    if (!user_uuid) {
      console.log("[/api/generate] ❌ [安全] 认证失败：未登录用户或无效 API Key");
      console.log("[/api/generate] ❌ [安全] 请求被拒绝，状态码: 401");
      return NextResponse.json(
        { success: false, error: "authentication_required" },
        { status: 401 }
      );
    }

    console.log("[/api/generate] ✅ [安全] 认证成功，用户UUID:", user_uuid);

    // 2. 解析请求参数 & UUID 验证
    const {
      prompt: userPrompt,
      imageUrl,
      imageUrls,
      style,
      elements,
      mode,
      model,
      aspect_ratio,
      size,
      width,
      height,
      max_images,
      batch_id,
      batch_index,
      client_request_id,
      // 如果客户端传了 user_uuid，必须与认证用户一致，防止伪造
      user_uuid: requestUserUuid,
    } = await req.json();

    console.log("[/api/generate] 🔐 [安全] user_uuid 来源说明:", {
      authenticated_user_uuid: user_uuid,
      has_request_user_uuid: !!requestUserUuid,
    });

    if (requestUserUuid && requestUserUuid !== user_uuid) {
      console.error("[/api/generate] ❌ [安全] 用户UUID不匹配", {
        authenticated: user_uuid,
        requested: requestUserUuid,
      });
      return NextResponse.json(
        { success: false, error: "user_uuid_mismatch" },
        { status: 403 }
      );
    }

    // Rate limiting（按 IP 维度限制，和用户认证互不冲突）
    const rateLimitKey = getRateLimitKey(req);
    if (!checkRateLimit(rateLimitKey)) {
      return NextResponse.json(
        { success: false, error: "daily_limit_exceeded" },
        { status: 429 }
      );
    }

    // 检查是否有提示词
    if (!userPrompt || !userPrompt.trim()) {
      return NextResponse.json(
        { success: false, error: "prompt_required" },
        { status: 400 }
      );
    }

    const prompt = userPrompt.trim();
    const stylePrompt =
      typeof style === "string" ? IMAGE_STYLE_PROMPTS[style] : undefined;
    const styleSuffix = stylePrompt ? `\n\nVisual style: ${stylePrompt}.` : "";
    const generationPrompt = styleSuffix
      ? `${prompt.slice(0, KIE_MAX_PROMPT_LENGTH - styleSuffix.length)}${styleSuffix}`
      : prompt;
    const isEditMode = mode === "edit";
    const requestedImageModel =
      model === "gpt-image-2" ? "gpt-image-2" : "nano-banana";

    // 组装多图（向后兼容 imageUrl）
    let images: string[] | undefined = undefined;
    if (Array.isArray(imageUrls)) {
      images = imageUrls.filter((u: any) => typeof u === "string" && u.length > 0);
    } else if (typeof imageUrl === "string" && imageUrl.length > 0) {
      images = [imageUrl];
    }

    const hasImages = !!images && images.length > 0;

    if (prompt.length > KIE_MAX_PROMPT_LENGTH) {
      return NextResponse.json(
        { success: false, error: "prompt_too_long_for_image_model" },
        { status: 400 }
      );
    }

    const moderation = moderateGenerationPrompt(prompt, "image", generationCountryFromHeaders(req.headers),
      videoBrowserSignalsFromHeaders(req.headers));
    if (!moderation.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: imageSafetyErrorForClient(moderation.error),
          moderation_error: moderation.error,
        },
        { status: 400 }
      );
    }

    if (isEditMode && !hasImages) {
      return NextResponse.json(
        { success: false, error: "edit_image_required" },
        { status: 400 }
      );
    }

    // KIE Nano Banana Edit supports up to 10 input images.
    if (images && images.length > KIE_MAX_IMAGE_COUNT) {
      return NextResponse.json(
        { success: false, error: "too_many_images" },
        { status: 400 }
      );
    }

    // Verify kie.ai API key exists
    const kieApiKey = process.env.KIE_API_KEY;
    if (!kieApiKey) {
      throw new Error('kie_api_key_missing');
    }

    // Verify webhook URL exists
    const configuredKieWebhookUrl = process.env.KIE_WEBHOOK_URL;
    if (!configuredKieWebhookUrl) {
      throw new Error('kie_webhook_url_missing');
    }
    const kieWebhookUrl = buildSignedKieImageWebhookUrl(configuredKieWebhookUrl);

    // 3. 生成记录ID
    const generationId = submittedTaskId() || moderatedTaskId() || getUuid();

    // A batch id may only be used by the account that created it. Single-image
    // requests omit these fields and retain the existing path unchanged.
    const isBatchChild = typeof batch_id === "string" && batch_id.length > 0;
    if (isBatchChild) {
      const batch = await findImageGenerationBatchByUuid(batch_id);
      if (!batch || batch.user_uuid !== user_uuid) {
        return NextResponse.json({ success: false, error: "invalid_batch" }, { status: 400 });
      }
      if (!Number.isInteger(batch_index) || batch_index < 1 || batch_index > batch.output_count) {
        return NextResponse.json({ success: false, error: "invalid_batch_index" }, { status: 400 });
      }
    }

    // Frontend model selection is presentation-only. KIE always uses Nano
    // Banana, with the edit variant selected only by generation mode.
    const kieModel = isEditMode
      ? KIE_NANO_BANANA_EDIT_MODEL
      : KIE_NANO_BANANA_MODEL;

    // 5. 处理图片URL（将 data:URL 上传到存储）
    const storage = newStorage();
    const ensurePublicUrls = async (urls: string[]): Promise<string[]> => {
      const results: string[] = [];
      for (const u of urls) {
        if (typeof u === "string" && u.startsWith("data:")) {
          try {
            const parts = u.split(",");
            const header = parts[0] || "";
            const base64Data = parts[1] || "";
            const match = header.match(/^data:(.+?);base64$/);
            const contentType = match ? match[1] : "image/png";
            
            // 确定文件类型和扩展名
            let finalContentType = contentType;
            let ext = "png";
            
            if (contentType.includes("jpeg") || contentType.includes("jpg")) {
              finalContentType = "image/jpeg";
              ext = "jpg";
            } else if (contentType.includes("png")) {
              finalContentType = "image/png";
              ext = "png";
            } else if (contentType.includes("webp")) {
              finalContentType = "image/webp";
              ext = "webp";
            } else {
              // 默认转换为 PNG
              finalContentType = "image/png";
              ext = "png";
            }
            
            // 将 base64 转换为 ArrayBuffer
            const buffer = base64ToArrayBuffer(base64Data);
            
            // 上传到 R2 存储（此时 user_uuid 一定存在）
            const key = `kie-inputs/${user_uuid}/${getUuid()}.${ext}`;
            const uploaded = await storage.uploadFile({
              body: buffer,
              key,
              contentType: finalContentType,
              disposition: "inline",
            });
            
            if (uploaded?.url) {
              results.push(uploaded.url);
            }
          } catch (e) {
            console.error("upload dataurl failed:", e);
          }
        } else {
          results.push(u);
        }
      }
      return results;
    };

    // 只有在编辑模式且有图片时才需要上传图片到 R2
    let publicImageUrls: string[] | undefined = undefined;
    if (isEditMode && hasImages) {
      publicImageUrls = await ensurePublicUrls(images!);
      console.log("🖼️ [图片处理] 编辑模式，处理后图片数量:", publicImageUrls?.length || 0);
      if (!publicImageUrls || publicImageUrls.length === 0) {
        return NextResponse.json(
          { success: false, error: "upload_failed" },
          { status: 400 }
        );
      }
    } else {
      console.log("🖼️ [图片处理] 文案转图片模式，不需要上传图片");
    }

    // 6. 构建 Nano Banana 请求体
    let kieRequestBody: any;
    if (isEditMode && hasImages) {
      // Nano Banana Edit (图片编辑，有图片)
      kieRequestBody = {
        model: kieModel,
        callBackUrl: kieWebhookUrl,
        input: {
          prompt: generationPrompt,
          output_format: "png",
          image_size: aspect_ratio || "1:1",
          nsfw_checker: true,
          image_urls: publicImageUrls,  // 必须提供图片
        }
      };
    } else {
      // Nano Banana (文案生成图片)
      kieRequestBody = {
        model: kieModel,
        callBackUrl: kieWebhookUrl,
        input: {
          prompt: generationPrompt,
          output_format: "png",
          nsfw_checker: true,
          image_size: aspect_ratio || "1:1", // 直接使用原始格式，无需映射
        }
      };
    }

    console.info("[/api/generate] provider request prepared", {
      user_uuid,
      generation_id: generationId,
      batch_id: isBatchChild ? batch_id : undefined,
      batch_index: isBatchChild ? batch_index : undefined,
      model: kieModel,
      mode: isEditMode ? "edit" : "t2i",
      input_image_count: publicImageUrls?.length || 0,
    });

    // 7. 立即扣除积分（防薅羊毛）
    const delayCredits = await getUserCredits(user_uuid);
    await applyGenerationWait(req.headers, delayCredits, CreditsAmount.GenerateCost);
    const hubRecord = await tryDirectImageHub({
      userUuid: user_uuid, clientRequestId: client_request_id || req.headers.get("x-generation-request-id"), provider: "kie",
      params: { prompt, generationPrompt, mode: isEditMode ? "edit" : "t2i", aspectRatio: aspect_ratio || "1:1",
        imageSize: size || "1K", publicImageUrls: publicImageUrls || [], requestedModel: requestedImageModel,
        grsaiModel: GRSAI_PRIMARY_IMAGE_MODEL, kieFallbackModel: kieModel },
      elements: elements || prompt, batchId: isBatchChild ? batch_id : undefined, batchIndex: isBatchChild ? batch_index : undefined,
    });
    if (hubRecord) return NextResponse.json({ success: true, generation_id: hubRecord.uuid,
      task_id: hubRecord.active_external_task_id || null, status: hubRecord.status });
    const creditReservationId = getUuid();
    const reserved = await reserveGenerationCredits({
      user_uuid,
      credits: CreditsAmount.GenerateCost,
      trans_no: creditReservationId,
    });
    if (!reserved) {
      console.warn("[/api/generate] credit reservation rejected", { user_uuid, generation_id: generationId, batch_id: isBatchChild ? batch_id : undefined });
      return NextResponse.json(
        { success: false, error: "insufficient_credits" },
        { status: 402 }
      );
    }
    console.info("[/api/generate] credit reserved", {
      user_uuid,
      generation_id: generationId,
      batch_id: isBatchChild ? batch_id : undefined,
      batch_index: isBatchChild ? batch_index : undefined,
      credit_trans_no: creditReservationId,
      credits: CreditsAmount.GenerateCost,
    });

    // Write the child task before the provider call. This makes provider-side
    // failures visible in production and links every debit to one task.
    const storedOriginalImageUrl =
      isEditMode && publicImageUrls && publicImageUrls.length > 0
        ? JSON.stringify(publicImageUrls)
        : imageUrl && typeof imageUrl === "string" && imageUrl.startsWith("data:")
          ? undefined
          : imageUrl;
    const createdAt = new Date().toISOString();
    try {
      await insertImageGeneration({
        uuid: generationId,
        user_uuid,
        original_image_url: storedOriginalImageUrl,
        generated_image_url: "",
        theme: "AI Generated",
        elements: elements || prompt,
        status: ImageGenerationStatus.Processing,
        credits_used: CreditsAmount.GenerateCost,
        created_at: createdAt,
        updated_at: createdAt,
        provider: "kie",
        model: kieModel,
        actual_provider: "kie",
        actual_model: kieModel,
        active_attempt_no: 1,
        active_attempt_started_at: createdAt,
        fallback_status: "none",
        refund_status: "none",
        provider_attempts: [{
          attemptNo: 1,
          role: "primary",
          provider: "kie",
          model: kieModel,
          event: "image_attempt_starting",
          status: "starting",
          trigger: "user_request",
          source: "submission",
          occurredAt: createdAt,
        }],
        request_params: {
          prompt,
          style: typeof style === "string" ? style : "auto",
          generationPrompt,
          mode: isEditMode ? "edit" : "t2i",
          aspectRatio: aspect_ratio || "1:1",
          imageSize: size || "1K",
          publicImageUrls: publicImageUrls || [],
          requestedModel: requestedImageModel,
          grsaiModel: GRSAI_PRIMARY_IMAGE_MODEL,
          kieFallbackModel: kieModel,
        },
        batch_id: isBatchChild ? batch_id : undefined,
        batch_index: isBatchChild ? batch_index : undefined,
        credit_trans_no: creditReservationId,
      });
    } catch (recordError) {
      // A missing/failed migration must never leave the user charged. No KIE
      // task has been created at this point, so refunding is safe and final.
      const refundTransNo = `image-refund:${generationId}`;
      await increaseCredits({
        user_uuid,
        trans_type: CreditsTransType.Refund,
        credits: CreditsAmount.GenerateCost,
        expired_at: getOneYearLaterTimestr(),
        trans_no: refundTransNo,
      });
      console.error("[/api/generate] task record insert failed; charge refunded", {
        generation_id: generationId,
        batch_id: isBatchChild ? batch_id : undefined,
        error: recordError instanceof Error ? recordError.message : String(recordError),
      });
      return NextResponse.json({ success: false, error: "generation_record_unavailable" }, { status: 503 });
    }

    // 8. 调用 kie.ai 创建任务
    let response: Response;
    try {
      response = await fetch("https://kieai.erweima.ai/api/v1/jobs/createTask", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${kieApiKey}`,
        },
        body: JSON.stringify(kieRequestBody),
      });
    } catch (providerError) {
      await updateImageGeneration(generationId, {
        provider_error_stage: "create_task",
        provider_error_message: "submission_unknown",
        provider_error_at: new Date().toISOString(),
      });
      console.error("[/api/generate] provider submission outcome unknown", providerError);
      return NextResponse.json({
        success: true,
        generation_id: generationId,
        task_id: null,
        status: "submission_unknown",
      }, { status: 202 });
    }

    // 9. 如果失败，退还积分
    if (!response.ok) {
      const errorText = await response.text();
      console.error("[/api/generate] provider task creation returned an error", { generation_id: generationId, provider_status: response.status });
      
      const refundTransNo = `image-refund:${generationId}`;
      await increaseCredits({
        user_uuid,
        trans_type: CreditsTransType.Refund,
        credits: CreditsAmount.GenerateCost,
        expired_at: getOneYearLaterTimestr(),
        trans_no: refundTransNo,
      });
      await updateImageGeneration(generationId, {
        status: ImageGenerationStatus.Failed,
        error_message: `kie_api_error: ${response.status}`,
        provider_error_code: String(response.status),
        provider_error_message: errorText.slice(0, 2000),
        provider_error_stage: "create_task",
        provider_error_at: new Date().toISOString(),
        refund_trans_no: refundTransNo,
        refund_status: "succeeded",
      });
      console.error("[/api/generate] provider task creation failed and credit refunded", {
        user_uuid,
        generation_id: generationId,
        batch_id: isBatchChild ? batch_id : undefined,
        batch_index: isBatchChild ? batch_index : undefined,
        provider_status: response.status,
        refund_trans_no: refundTransNo,
      });
      
      throw new Error(`kie_api_error: ${response.status} ${errorText}`);
    }

    const kieResponse = await response.json();
    // 获取 kie.ai 返回的真实 taskId
    const kieTaskId = kieResponse.data?.taskId;
    if (!kieTaskId) {
      console.error("[/api/generate] provider response missing task id", { generation_id: generationId });
      if (user_uuid) {
        const refundTransNo = `image-refund:${generationId}`;
        await increaseCredits({
          user_uuid,
          trans_type: CreditsTransType.Refund,
          credits: CreditsAmount.GenerateCost,
          expired_at: getOneYearLaterTimestr(),
          trans_no: refundTransNo,
        });
        await updateImageGeneration(generationId, {
          status: ImageGenerationStatus.Failed,
          error_message: "kie_api_error: No taskId returned",
          provider_error_code: "missing_task_id",
          provider_error_message: JSON.stringify(kieResponse).slice(0, 2000),
          provider_error_stage: "create_task",
          provider_error_at: new Date().toISOString(),
          refund_trans_no: refundTransNo,
          refund_status: "succeeded",
        });
        console.error("[/api/generate] provider response missing task id and credit refunded", {
          user_uuid,
          generation_id: generationId,
          batch_id: isBatchChild ? batch_id : undefined,
          batch_index: isBatchChild ? batch_index : undefined,
          refund_trans_no: refundTransNo,
        });
      }
      throw new Error("kie_api_error: No taskId returned");
    }

    // 10. Provider task id is written to the already-created child task.
    await updateImageGeneration(generationId, {
      kie_task_id: kieTaskId,
      active_external_task_id: kieTaskId,
      provider_last_state: "processing",
    });
    console.info("[/api/generate] task created", {
      generation_id: generationId,
      batch_id: isBatchChild ? batch_id : undefined,
      batch_index: isBatchChild ? batch_index : undefined,
      kie_task_id: kieTaskId,
      user_uuid,
    });

    // 11. 立即返回 task_id
    return NextResponse.json({
      success: true,
      task_id: kieTaskId,
      generation_id: generationId,
      status: 'processing',
    });

  } catch (error) {
    console.error("Error generating image:", error);
    
    return NextResponse.json(
      {
        success: false,
        error: "generation_failed",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  return withContentModeration(req, "image", "legacy:generate", generateWithoutModeration, {regionalOnly:true});
}
