import { getSupabaseClient,getTableName } from '@/models/db';
import { gateImageOutput } from './content-moderation-output';
/** Recovery of accepted, moderated Replicate work only. No provider creation,
 * fallback, charge, or historical-task replay is performed here. */
export async function recoverReplicateModeration(record:any) {
  if (record.request_params?.runtime === 'face-swap-v1') {
    const { syncFaceSwap } = await import('./face-swap/runtime');
    await syncFaceSwap(record);
    return;
  }
  const id=record.active_external_task_id||record.replicate_prediction_id||record.replicate_task_id;
  if(!id||!process.env.REPLICATE_API_TOKEN) return;
  const lease=await getSupabaseClient().from(getTableName('image_generations')).update({
    provider_next_poll_at:new Date(Date.now()+60000).toISOString()
  }).eq('uuid',record.uuid).eq('status','processing')
    .or(`provider_next_poll_at.is.null,provider_next_poll_at.lte.${new Date().toISOString()}`).select('uuid').maybeSingle();
  if(lease.error)throw Error('moderation_provider_lease_failed');
  if(!lease.data)return;
  const response=await fetch(`https://api.replicate.com/v1/predictions/${encodeURIComponent(id)}`,{
    redirect:'manual',signal:AbortSignal.timeout(15000),headers:{Authorization:`Bearer ${process.env.REPLICATE_API_TOKEN}`}
  });
  if(!response.ok)throw Error('moderation_provider_poll_failed');
  const prediction=await response.json();
  if(prediction.id!==id)throw Error('moderation_provider_identity_mismatch');
  if(prediction.status==='succeeded'){
    const url=typeof prediction.output==='string'?prediction.output:Array.isArray(prediction.output)?prediction.output[0]:undefined;
    if(typeof url!=='string'||!url.startsWith('https://'))throw Error('moderation_provider_output_missing');
    await gateImageOutput({...record,actual_provider:'replicate'},url,id);
  }
}
