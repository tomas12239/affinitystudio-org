import { imageCreditCost } from "@/lib/image-credit-cost";
import {createHash} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {withContentModeration} from "@/lib/content-moderation";
import {getUserUuid} from "@/services/user";
import {getUserCredits} from "@/services/credit";
import {applyGenerationWait} from "@/lib/regional-delay";
import {findImageGenerationByUuid} from "@/models/image-generation";
import {findImageGenerationBatchByUuid} from "@/models/image-generation-batch";
import {createImageGenerationParent,generationIdFromClientRequest} from "@/lib/image-generation-submission";
import {prepareGenerationInputUrls} from "@/lib/image-generation-assets";
import {IMAGE_DIMENSIONS,SELECTED_IMAGE_RUNTIME,referenceLimit,selectedImagePlan,type SelectedImageModel} from "./catalog";
import {isSelectedImageJob} from "./engine";
import {selectedImageEngine,selectedImageStatus,syncSelectedImage} from "./runtime";
import {verifyCallback} from "./signing";
import {callbackTaskId} from "./providers";
const json=(data:unknown,status=200)=>NextResponse.json(data,{status,headers:{"Cache-Control":"no-store"}});
const error=(code:string,status:number)=>json({success:false,error:code},status);
export function generateSelectedImage(model:SelectedImageModel,req:NextRequest) {
  return withContentModeration(req,"image",`selected:${model}`,async(request)=>{
    try {
      const userUuid=await getUserUuid();
      if(!userUuid) return error("authentication_required",401);
      let body:any;
      try {body=await request.json();} catch {return error("invalid_request_body",400);}
      if(!body || typeof body!=="object" || Array.isArray(body)) return error("invalid_request_body",400);
      if(body.model!==model) return error("invalid_model",400);
      if(body.user_uuid && body.user_uuid!==userUuid) return error("user_uuid_mismatch",403);
      const clientId=body.client_request_id || request.headers.get("x-generation-request-id");
      if(typeof clientId!=="string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(clientId)) return error("generation_request_id_required",400);
      const prompt=typeof body.prompt==="string" ? body.prompt.trim():"";
      if(!prompt) return error("prompt_required",400);
      if(prompt.length>1000) return error("prompt_too_long_for_image_model",400);
      const images=body.imageUrls===undefined ? []:body.imageUrls;
      if(!Array.isArray(images) || images.some(x=>typeof x!=="string" || !x)) return error("invalid_image_data",400);
      if(images.length>referenceLimit(model)) return error("too_many_images",400);
      if(body.mode!=="t2i" && body.mode!=="edit") return error("invalid_mode",400);
      if(body.mode==="t2i" && images.length) return error("invalid_image_count",400);
      if(body.mode==="edit" && !images.length) return error("edit_image_required",400);
      const ratio=body.aspect_ratio==="auto" || !body.aspect_ratio ? "1:1":body.aspect_ratio;
      if(!Object.hasOwn(IMAGE_DIMENSIONS,ratio) || (model==="qwen-image" && !["1:1","16:9","9:16","4:3","3:4"].includes(ratio))) return error("invalid_aspect_ratio",400);
      if(body.batch_id) {
        const batch=await findImageGenerationBatchByUuid(body.batch_id);
        if(!batch || batch.user_uuid!==userUuid || batch.prompt.trim()!==prompt || !Number.isInteger(body.batch_index) || body.batch_index<1 || body.batch_index>batch.output_count) return error("invalid_batch",400);
      }
      const fingerprint=createHash("sha256").update(JSON.stringify([model,body.mode,prompt,ratio,images,body.batch_id || null,body.batch_index || null])).digest("hex");
      const generationId=generationIdFromClientRequest(clientId);
      const existing=await findImageGenerationByUuid(generationId);
      const matches=(record:NonNullable<typeof existing>)=>record.user_uuid===userUuid && isSelectedImageJob(record) && record.request_params?.requestFingerprint===fingerprint;
      if(existing) return matches(existing) ? json({success:true,generation_id:existing.uuid,status:existing.status}) : error("generation_request_conflict",409);
      const creditCost=imageCreditCost(model);
      const credits=await getUserCredits(userUuid);
      if(credits.left_credits<creditCost) return error("insufficient_credits",402);
      await applyGenerationWait(request.headers,credits,creditCost);
      const publicImages=images.length ? await prepareGenerationInputUrls({urls:images,userUuid,prefix:"generation-inputs"}) : [];
      const primary=selectedImagePlan(model,body.mode)[0];
      const parent=await createImageGenerationParent({generationId,userUuid,credits:creditCost,route:{key:model,primary},
        params:{runtime:SELECTED_IMAGE_RUNTIME,requestedModel:model,requestFingerprint:fingerprint,
          prompt,mode:body.mode,aspectRatio:ratio,imageSize:"1K",publicImageUrls:publicImages,grsaiModel:"",kieFallbackModel:""},
        elements:prompt,batchId:body.batch_id,batchIndex:body.batch_index});
      if(!matches(parent.record)) return error("generation_request_conflict",409);
      const progressed=parent.created ? (parent.record.request_params?.hubModel ? await (await import("@/lib/image-hub")).syncImageHub(parent.record) : await selectedImageEngine.start(parent.record)):parent.record;
      return json({success:true,generation_id:progressed.uuid,status:progressed.status});
    } catch(e) {
      const code=e instanceof Error ? e.message:"generation_failed";
      if(code==="insufficient_credits") return error(code,402);
      if(/^(invalid_image|image_(size|format|resolution|url)|upload_failed)/.test(code)) return error(code,400);
      // Do not log raw provider bodies, secrets, callback tokens or input URLs.
      console.error("[SelectedImage] submission_failed",{model});
      return error("generation_failed",500);
    }
  });
}
export async function getSelectedImageStatus(model:SelectedImageModel,req:NextRequest) {
  try {
    const user=await getUserUuid();
    if(!user) return error("authentication_required",401);
    const id=req.nextUrl.searchParams.get("generation_id");
    if(!id) return error("missing_generation_id",400);
    const r=await findImageGenerationByUuid(id);
    if(!r || !isSelectedImageJob(r) || r.request_params?.requestedModel!==model) return error("record_not_found",404);
    if(r.user_uuid!==user) return error("forbidden",403);
    return json({success:true,data:selectedImageStatus(await syncSelectedImage(r))});
  } catch {return error("query_failed",503);}
}
export async function selectedImageWebhook(model:SelectedImageModel,req:NextRequest) {
  const auth=verifyCallback(model,req.nextUrl);
  if(!auth) return error("invalid_webhook_signature",401);
  try {
    const payload=await req.json();
    const taskId=callbackTaskId(auth.provider,payload);
    if(!taskId) return error("invalid_webhook_payload",400);
    const r=await findImageGenerationByUuid(auth.id);
    if(!r || !isSelectedImageJob(r) || r.request_params?.requestedModel!==model) return error("record_not_found",404);
    if(r.request_params?.hubModel) return json({success:true});
    await selectedImageEngine.webhook(r,auth.attempt,auth.provider,taskId);
    return json({success:true});
  } catch {return error("webhook_processing_failed",503);}
}
