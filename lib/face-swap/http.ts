import { generationCountryFromHeaders } from "@/lib/generation-content-safety";
import { matchesRestrictedPresentation } from "@/lib/regional-presentation-policy";
import { FACE_SWAP_CREDITS } from "@/lib/image-credit-cost";
import { createHash } from "node:crypto";
import { after, NextRequest, NextResponse } from "next/server";
import { withContentModeration } from "@/lib/content-moderation";
import { getUserUuid } from "@/services/user";
import { getUserCredits } from "@/services/credit";
import { applyGenerationWait } from "@/lib/regional-delay";
import { getSupabaseClient, getTableName } from "@/models/db";
import { findImageGenerationByUuid } from "@/models/image-generation";
import { findImageGenerationBatchByUuid } from "@/models/image-generation-batch";
import { createImageGenerationParent, generationIdFromClientRequest } from "@/lib/image-generation-submission";
import { prepareGenerationInputUrls } from "@/lib/image-generation-assets";
import { FACE_SWAP_RUNTIME, FACE_SWAP_MODEL, faceSwapPlan } from "./catalog";
import { isFaceSwapJob } from "./engine";
import { faceSwapEngine, faceSwapStatus, syncFaceSwap } from "./runtime";
import { verifyCallback } from "./signing";
import { callbackTaskId, faceSwapConfigured } from "./providers";
const json = (data: unknown, status = 200) => NextResponse.json(data, {status, headers: {"Cache-Control": "no-store"}});
const error = (code: string, status: number) => json({success: false, error: code}, status);
export async function generateFaceSwap(req: NextRequest) {
  // Enforce independently of homepage visibility and moderation configuration.
  // Cloudflare overwrites cf-ipcountry; never use client JSON or an account's saved country.
  const languages = [req.headers.get("x-video-browser-languages"), req.headers.get("accept-language")]
    .flatMap(value => (value || "").split(","))
    .map(value => value.split(";")[0].trim()).filter(Boolean);
  if (matchesRestrictedPresentation(generationCountryFromHeaders(req.headers), {
    languages, timeZone: req.headers.get("x-video-browser-timezone"),
  })) return error("face_swap_region_restricted", 403);

  return withContentModeration(req, "image", "face-swap", async request => {
    try {
      const userUuid = await getUserUuid();
      if (!userUuid) return error("authentication_required", 401);
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== "object" || Array.isArray(body)) return error("invalid_request_body", 400);
      const clientId = body.client_request_id;
      if (typeof clientId !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(clientId) ||
        (request.headers.has("x-generation-request-id") && request.headers.get("x-generation-request-id") !== clientId)) return error("generation_request_id_required", 400);
      const images = body.imageUrls;
      // One target photo and one donor photo. Both pass the common input moderation gate.
      if (!Array.isArray(images) || images.length !== 2 || images.some(x => typeof x !== "string" || !x)) return error("two_images_required", 400);
      if (body.model !== FACE_SWAP_MODEL || body.mode !== "edit") return error("invalid_model", 400);
      if (body.batch_id !== undefined || body.batch_index !== undefined) {
        if (typeof body.batch_id !== "string" || !Number.isInteger(body.batch_index)) return error("invalid_batch",400);
        const batch = await findImageGenerationBatchByUuid(body.batch_id);
        if (!batch || batch.user_uuid !== userUuid || batch.prompt !== "Image face swap" || batch.mode !== "edit" ||
          body.batch_index < 1 || body.batch_index > batch.output_count) return error("invalid_batch",400);
      }
      // Keep old single-task fingerprints compatible with in-flight requests.
      const fingerprint = createHash("sha256").update(JSON.stringify(body.batch_id ? [FACE_SWAP_MODEL,images,body.batch_id,body.batch_index] : [FACE_SWAP_MODEL,images])).digest("hex");
      const generationId = generationIdFromClientRequest(clientId);
      const existing = await findImageGenerationByUuid(generationId);
      const matches = (r: NonNullable<typeof existing>) => r.user_uuid === userUuid && isFaceSwapJob(r) && r.request_params?.requestFingerprint === fingerprint;
      if (existing) return matches(existing) ? json({success: true, generation_id: existing.uuid, status: existing.status}) : error("generation_request_conflict", 409);
      // Before upload/charge: do not silently turn an unconfigured primary into a paid fallback.
      if (!faceSwapConfigured()) return error("face_swap_not_configured", 503);
      const credits = await getUserCredits(userUuid);
      if (credits.left_credits < FACE_SWAP_CREDITS) return error("insufficient_credits", 402);
      await applyGenerationWait(request.headers, credits, FACE_SWAP_CREDITS);
      const publicImages = await prepareGenerationInputUrls({urls: images, userUuid, prefix: "face-swap-inputs"});
      const parent = await createImageGenerationParent({generationId, userUuid, credits: FACE_SWAP_CREDITS, route: {key: FACE_SWAP_MODEL, primary: faceSwapPlan()[0]},
        params: {runtime: FACE_SWAP_RUNTIME, tool: "face_swap", requestedModel: FACE_SWAP_MODEL, requestFingerprint: fingerprint,
          prompt: "Image face swap", mode: "edit", aspectRatio: "auto", imageSize: "original", publicImageUrls: publicImages, grsaiModel: "", kieFallbackModel: ""},
        elements: "Face Swap", batchId:body.batch_id, batchIndex:body.batch_index});
      if (!matches(parent.record)) return error("generation_request_conflict", 409);
      if (parent.created) after(async()=>{try {await faceSwapEngine.start(parent.record);} catch {console.warn("[FaceSwap] submission_recovery_pending");}});
      const progressed = parent.record;
      return json({success: true, generation_id: progressed.uuid, status: progressed.status});
    } catch (e) {
      const code = e instanceof Error ? e.message : "generation_failed";
      if (code === "insufficient_credits") return error(code, 402);
      if (/^(invalid_image|image_(size|format|resolution|url)|upload_failed)/.test(code)) return error(code, 400);
      console.error("[FaceSwap] submission_failed");
      return error("generation_failed", 500);
    }
  });
}
export async function getFaceSwapStatus(req: NextRequest) {
  try {
    const user = await getUserUuid();
    if (!user) return error("authentication_required", 401);
    let id = req.nextUrl.searchParams.get("generation_id");
    const clientId = req.nextUrl.searchParams.get("client_request_id");
    if (!id && clientId) {
      const {data: envelope, error: lookupError} = await getSupabaseClient().from(getTableName("moderation_submissions"))
        .select("id,endpoint,response_json,response_status").eq("user_uuid", user).eq("client_request_id", clientId).maybeSingle();
      if (lookupError) throw lookupError;
      if (envelope && !/^\/api\/face-swap\/generate\/?$/.test(envelope.endpoint)) return error("record_not_found", 404);
      if (envelope?.response_json?.success === false && envelope.response_status >= 400) return json(envelope.response_json, envelope.response_status);
      id = envelope?.id || clientId;
    }
    if (!id) return error("missing_generation_id", 400);
    const r = await findImageGenerationByUuid(id);
    if (!r || !isFaceSwapJob(r)) return error("record_not_found", 404);
    if (r.user_uuid !== user) return error("forbidden", 403);
    after(async()=>{try {await syncFaceSwap(r);} catch {console.warn("[FaceSwap] status_recovery_pending");}});
    return json({success: true, data: faceSwapStatus(r)});
  } catch { return error("query_failed", 503); }
}
export async function faceSwapWebhook(req: NextRequest) {
  const auth = verifyCallback(req.nextUrl);
  if (!auth) return error("invalid_webhook_signature", 401);
  try {
    const taskId = callbackTaskId(auth.provider, await req.json());
    if (!taskId) return error("invalid_webhook_payload", 400);
    const r = await findImageGenerationByUuid(auth.id);
    if (!r || !isFaceSwapJob(r)) return error("record_not_found", 404);
    // A signed, per-attempt capability only wakes the task. Authenticated GET verifies
    // its model/identity/output. Defer that work to meet providers' callback deadlines.
    const accepted = await faceSwapEngine.acceptWebhook(r, auth.attempt, auth.provider, taskId);
    if (accepted) after(async () => { try { await syncFaceSwap(accepted); }
      catch { console.error("[FaceSwap] callback_recovery_pending"); } });
    return json({success: true});
  } catch { return error("webhook_processing_failed", 503); }
}
