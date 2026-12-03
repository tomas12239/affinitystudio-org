import { getSupabaseClient,getTableName } from "@/models/db";
import { findImageGenerationByUuid } from "@/models/image-generation";
import { failImageGenerationAndRefundOnce,reconcileImageGenerationRefund } from "@/lib/image-generation-finalizer";
import { downloadValidateAndStoreGeneratedImage } from "@/lib/image-generation-assets";
import { gateImageOutput,resumeModeratedOutput,readModeratedTask } from "@/lib/content-moderation-output";
import { createSelectedImageEngine,isSelectedImageJob,type Job,type Patch } from "./engine";
import { callbackUrl } from "./signing";
import { submitProvider,queryProvider } from "./providers";
import { SELECTED_IMAGE_RUNTIME,type SelectedImageModel } from "./catalog";
export async function selectedImageCAS(r:Job,patch:Patch) {
  let query=getSupabaseClient().from(getTableName("image_generations")).update({...patch,updated_at:new Date().toISOString()})
    .eq("uuid",r.uuid).eq("status",r.status).eq("request_params->>runtime",SELECTED_IMAGE_RUNTIME)
    .eq("active_attempt_no",r.active_attempt_no || 1).eq("actual_provider",r.actual_provider)
    .eq("updated_at",r.updated_at);
  for(const field of ["active_external_task_id","provider_last_state","provider_next_poll_at"] as const) {
    query=r[field] == null ? query.is(field,null) : query.eq(field,r[field]);
  }
  const {data,error}=await query.select("*").maybeSingle();
  if(error) throw error;
  return data as Job | undefined;
}
export const selectedImageEngine=createSelectedImageEngine({
  now:Date.now,taskId:()=>crypto.randomUUID(),get:findImageGenerationByUuid,cas:selectedImageCAS,
  query:queryProvider,
  submit:async (target,input,id,r)=>{
    let callback: string;
    try { callback = callbackUrl(input.model,r.uuid,r.active_attempt_no || 1,target.provider); }
    catch { return {outcome:"rejected",code:"callback_configuration_missing",retryable:false}; }
    return submitProvider(target,input,id,callback);
  },
  fail:async (r,code)=>{
    await failImageGenerationAndRefundOnce({record:r,errorCode:code.includes("policy") ? "generation_policy_refunded" : code.includes("timeout") ? "generation_timeout_refunded" : "generation_failed_refunded",
      providerCode:code,providerMessage:code,stage:"selected_image",provider:r.actual_provider as "runware"|"kie",attemptNo:r.active_attempt_no,
      externalTaskId:r.active_external_task_id,fallbackExhausted:true});
    return await findImageGenerationByUuid(r.uuid) || r;
  },
  deliver:async(r,url)=>{
    if(await gateImageOutput(r,url,r.active_external_task_id!)) return await readModeratedTask("image",r.uuid);
    const stored=await downloadValidateAndStoreGeneratedImage({sourceUrl:url,userUuid:r.user_uuid,generationUuid:r.uuid,provider:r.actual_provider!});
    const completed=await selectedImageCAS(r,{status:"completed",generated_image_url:stored.url,r2_url:stored.url,
      provider_last_state:"succeeded",provider_next_poll_at:null as any,fallback_status:(r.active_attempt_no || 1)===3 ? "succeeded":"none"});
    return completed || await findImageGenerationByUuid(r.uuid) || r;
  },
});
export async function syncSelectedImage(r:Job) {
  if(r.request_params?.hubModel) return (await import("@/lib/image-hub")).syncImageHub(r);
  if(!isSelectedImageJob(r)) return r;
  if(r.status==="moderating") {await resumeModeratedOutput(r.uuid);return await readModeratedTask("image",r.uuid);}
  if(r.status==="failed") {await reconcileImageGenerationRefund(r);return await findImageGenerationByUuid(r.uuid) || r;}
  return selectedImageEngine.sync(r);
}
export function selectedImageStatus(r:Job) {
  return {uuid:r.uuid,status:r.status,generated_image_url:r.generated_image_url,
    error_code:r.status==="failed" ? (r.refund_status==="succeeded" ? r.error_message : "generation_failed") : undefined,
    refund_status:r.refund_status,model:r.request_params?.requestedModel as SelectedImageModel,
    actual_provider:r.actual_provider,actual_model:r.actual_model,active_attempt_no:r.active_attempt_no,fallback_status:r.fallback_status};
}

/** Recover only this runtime, including requests made while moderation is disabled. */
export async function recoverSelectedImages() {
  const table = () => getSupabaseClient().from(getTableName("image_generations"));
  const now = new Date().toISOString();
  const [pending, refunds] = await Promise.all([
    table().select("*").eq("request_params->>runtime", SELECTED_IMAGE_RUNTIME)
      .eq("status", "processing").or(`provider_next_poll_at.is.null,provider_next_poll_at.lte.${now}`)
      .order("updated_at").limit(9),
    table().select("*").eq("request_params->>runtime", SELECTED_IMAGE_RUNTIME)
      .eq("status", "failed").in("refund_status", ["pending", "failed"])
      .order("updated_at").limit(9),
  ]);
  if (pending.error || refunds.error) throw Error("selected_image_recovery_unavailable");
  const records = [...(pending.data || []), ...(refunds.data || [])] as Job[];
  for (let i = 0; i < records.length; i += 3) {
    await Promise.all(records.slice(i, i + 3).map(r => syncSelectedImage(r)));
  }
  return { examined: records.length };
}
