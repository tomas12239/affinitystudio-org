import { getSupabaseClient,getTableName } from "@/models/db";
import { findImageGenerationByUuid } from "@/models/image-generation";
import { failImageGenerationAndRefundOnce,reconcileImageGenerationRefund } from "@/lib/image-generation-finalizer";
import { downloadValidateAndStoreGeneratedImage } from "@/lib/image-generation-assets";
import { gateImageOutput,resumeModeratedOutput,readModeratedTask } from "@/lib/content-moderation-output";
import { createFaceSwapEngine,isFaceSwapJob,type Job,type Patch } from "./engine";
import { callbackUrl } from "./signing";
import { submitProvider,queryProvider } from "./providers";
import { FACE_SWAP_RUNTIME,type FaceSwapProvider } from "./catalog";
export async function faceSwapCAS(r:Job,patch:Patch) {
  let query=getSupabaseClient().from(getTableName("image_generations")).update({...patch,updated_at:new Date(Math.max(Date.now(),Date.parse(r.updated_at || "")+1 || 0)).toISOString()})
    .eq("uuid",r.uuid).eq("status",r.status).eq("request_params->>runtime",FACE_SWAP_RUNTIME)
    .eq("active_attempt_no",r.active_attempt_no || 1).eq("actual_provider",r.actual_provider)
    .eq("updated_at",r.updated_at);
  for(const field of ["active_external_task_id","provider_last_state","provider_next_poll_at"] as const) {
    query=r[field] == null ? query.is(field,null) : query.eq(field,r[field]);
  }
  const {data,error}=await query.select("*").maybeSingle();
  if(error) throw error;
  return data as Job | undefined;
}
export const faceSwapEngine=createFaceSwapEngine({
  now:Date.now,taskId:()=>crypto.randomUUID(),get:findImageGenerationByUuid,cas:faceSwapCAS,
  query:queryProvider,
  submit:async (target,input,id,r)=>{
    let callback: string;
    try { callback = callbackUrl(r.uuid,r.active_attempt_no || 1,target.provider); }
    catch { return {outcome:"rejected",code:"callback_configuration_missing",retryable:false}; }
    return submitProvider(target,input,id,callback);
  },
  fail:async (r,code)=>{
    await failImageGenerationAndRefundOnce({record:r,errorCode:code.includes("policy") ? "generation_policy_refunded" : code.includes("timeout") ? "generation_timeout_refunded" : "generation_failed_refunded",
      providerCode:code,providerMessage:code,stage:"face_swap",provider:r.actual_provider as FaceSwapProvider,attemptNo:r.active_attempt_no,
      externalTaskId:r.active_external_task_id,fallbackExhausted:true});
    return await findImageGenerationByUuid(r.uuid) || r;
  },
  deliver:async(r,url)=>{
    if(await gateImageOutput(r,url,r.active_external_task_id!)) return await readModeratedTask("image",r.uuid);
    // Match AI Image: publish provider success first, then persist the media to R2.
    const completed=await faceSwapCAS(r,{status:"completed",generated_image_url:url,
      provider_last_state:"storage_pending",provider_next_poll_at:null as any,fallback_status:(r.active_attempt_no || 1)===3 ? "succeeded":"none"});
    return completed ? persistFaceSwapResult(completed) : await findImageGenerationByUuid(r.uuid) || r;
  },
});
export async function persistFaceSwapResult(r:Job):Promise<Job> {
  if(r.status!=="completed" || r.r2_url || !r.generated_image_url || Date.parse(r.provider_next_poll_at || "")>Date.now())return r;
  const claimed=await faceSwapCAS(r,{provider_last_state:"storage_pending",provider_next_poll_at:new Date(Date.now()+120000).toISOString()});
  if(!claimed)return await findImageGenerationByUuid(r.uuid) || r;
  try {
    const stored=await downloadValidateAndStoreGeneratedImage({sourceUrl:claimed.generated_image_url!,userUuid:claimed.user_uuid,generationUuid:claimed.uuid,provider:claimed.actual_provider!});
    return await faceSwapCAS(claimed,{generated_image_url:stored.url,r2_url:stored.url,provider_last_state:"succeeded",provider_next_poll_at:null as any}) || await findImageGenerationByUuid(r.uuid) || claimed;
  } catch {
    // Media-transfer failures do not turn an already successful generation into a refund/retry.
    return await faceSwapCAS(claimed,{provider_last_state:"storage_pending",provider_next_poll_at:new Date(Date.now()+30000).toISOString()}) || await findImageGenerationByUuid(r.uuid) || claimed;
  }
}
export async function syncFaceSwap(r:Job) {
  if(!isFaceSwapJob(r)) return r;
  if(r.status==="moderating") {await resumeModeratedOutput(r.uuid);return await readModeratedTask("image",r.uuid);}
  if(r.status==="completed")return persistFaceSwapResult(r);
  if(r.status==="failed") {await reconcileImageGenerationRefund(r);return await findImageGenerationByUuid(r.uuid) || r;}
  return faceSwapEngine.sync(r);
}
export function faceSwapStatus(r:Job) {
  return {uuid:r.uuid,status:r.status,generated_image_url:r.r2_url || r.generated_image_url,storage_pending:r.status==="completed"&&!r.r2_url,
    batch_id:r.batch_id,batch_index:r.batch_index,
    error_code:r.status==="failed" ? (r.refund_status==="succeeded" ? r.error_message : "generation_failed") : undefined,
    refund_status:r.refund_status,model:r.request_params?.requestedModel as string,
    actual_provider:r.actual_provider,actual_model:r.actual_model,active_attempt_no:r.active_attempt_no,fallback_status:r.fallback_status};
}

/** Recover only this runtime, including requests made while moderation is disabled. */
export async function recoverFaceSwaps() {
  const table = () => getSupabaseClient().from(getTableName("image_generations"));
  const now = new Date().toISOString();
  const [pending, refunds] = await Promise.all([
    table().select("*").eq("request_params->>runtime", FACE_SWAP_RUNTIME)
      .or("status.eq.processing,and(status.eq.completed,provider_last_state.eq.storage_pending)").or(`provider_next_poll_at.is.null,provider_next_poll_at.lte.${now}`)
      .order("updated_at").limit(9),
    table().select("*").eq("request_params->>runtime", FACE_SWAP_RUNTIME)
      .eq("status", "failed").in("refund_status", ["pending", "failed"])
      .order("updated_at").limit(9),
  ]);
  if (pending.error || refunds.error) throw Error("face_swap_recovery_unavailable");
  const records = [...(pending.data || []), ...(refunds.data || [])] as Job[];
  for (let i = 0; i < records.length; i += 3) {
    await Promise.all(records.slice(i, i + 3).map(r => syncFaceSwap(r)));
  }
  return { examined: records.length };
}
