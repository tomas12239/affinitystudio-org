import { imageCreditCost } from "@/lib/image-credit-cost";
import { applyGenerationWait } from "@/lib/regional-delay";
import { NextRequest, NextResponse } from "next/server";
import { getUuid } from "@/lib/hash";
import { insertImageGenerationBatch } from "@/models/image-generation-batch";
import { getUserUuid } from "@/services/user";
import { getUserCredits } from "@/services/credit";
import { generationCountryFromHeaders, imageSafetyErrorForClient, moderateGenerationPrompt, videoBrowserSignalsFromHeaders } from "@/lib/generation-content-safety";

const MAX_OUTPUT_COUNT = 10;

// Creates only the parent audit record. Each output is still created through
// /api/generate so charging, KIE calls and task-status handling stay per image.
export async function POST(req: NextRequest) {
  try {
    const user_uuid = await getUserUuid();
    if (!user_uuid) {
      return NextResponse.json({ success: false, error: "authentication_required" }, { status: 401 });
    }

    const { prompt, mode, aspect_ratio, output_count, model } = await req.json();
    const count = Number(output_count);
    if (typeof prompt !== "string" || !prompt.trim()) {
      return NextResponse.json({ success: false, error: "prompt_required" }, { status: 400 });
    }
    const safety = moderateGenerationPrompt(prompt, "image", generationCountryFromHeaders(req.headers),
      videoBrowserSignalsFromHeaders(req.headers));
    if (!safety.allowed) {
      return NextResponse.json({ success: false, error: imageSafetyErrorForClient(safety.error), moderation_error: safety.error }, { status: 400 });
    }
    if (!Number.isInteger(count) || count < 2 || count > MAX_OUTPUT_COUNT) {
      return NextResponse.json({ success: false, error: "invalid_output_count" }, { status: 400 });
    }

    // Give the batch UI one clear paywall response instead of creating a
    // partial batch and discovering insufficient credits child by child.
    // Child routes still reserve each debit atomically to prevent races.
    const userCredits = await getUserCredits(user_uuid);
    if (userCredits.left_credits < count * imageCreditCost(model)) {
      await applyGenerationWait(req.headers, userCredits, count * imageCreditCost(model));
      return NextResponse.json(
        { success: false, error: "insufficient_credits" },
        { status: 402 }
      );
    }

    const now = new Date().toISOString();
    const batch = await insertImageGenerationBatch({
      uuid: getUuid(),
      user_uuid,
      prompt: prompt.trim(),
      mode: typeof mode === "string" ? mode : "",
      aspect_ratio: typeof aspect_ratio === "string" ? aspect_ratio : undefined,
      output_count: count,
      created_at: now,
      updated_at: now,
    });

    console.info("[image-batch] created", { batch_id: batch.uuid, user_uuid, output_count: count });
    return NextResponse.json({ success: true, batch_id: batch.uuid });
  } catch (error) {
    console.error("[image-batch] create failed", error);
    return NextResponse.json({ success: false, error: "batch_creation_failed" }, { status: 500 });
  }
}
