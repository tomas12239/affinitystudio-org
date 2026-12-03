import { NextRequest, NextResponse } from 'next/server';
import { withContentModeration, moderationTable } from './content-moderation';
import { gateImageOutput, readModeratedTask, resumeModeratedOutput } from './content-moderation-output';
import { readFreeReviewOwner } from './free-image-review-session';
import { consumeFreeImageDailyLimit } from './free-tool-daily-limit';
import { getValidHfSession, setHfSessionCookie } from './huggingface-oauth';
import { generateConnectedHfImage, isConnectedFreeImageModelId, isConnectedFreeImageAspectRatio, isConnectedFreeImageMode } from './huggingface-free-image';
import { insertImageGeneration, updateImageGeneration } from '@/models/image-generation';

const json = (body: unknown, status=200) => NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
const fail = (error: string, status=400) => json({success:false,error},status);
export async function reviewedFreeImageStatus(req: NextRequest) {
  try {
    const owner = readFreeReviewOwner(req);
    if (!owner) return fail('free_review_session_required',401);
    const clientId = req.nextUrl.searchParams.get('client_request_id');
    if (!clientId || !/^[a-zA-Z0-9_-]{16,100}$/.test(clientId)) return fail('generation_request_id_required');
    const {data:s,error} = await moderationTable('submissions').select('id,status,response_json,response_status,endpoint')
      .eq('user_uuid',owner).eq('client_request_id',clientId).maybeSingle();
    if (error) return fail('content_moderation_unavailable',503);
    if (!s || s.endpoint !== '/api/free-image/generate') return fail('record_not_found',404);
    if (s.status === 'checking') return json({success:false,error:'moderation_pending'},202);
    if (s.response_json?.success === false) return json(s.response_json,s.response_status);
    const record = await readModeratedTask('image',s.id);
    if (record.user_uuid !== owner || record.provider !== 'huggingface') return fail('record_not_found',404);
    await recoverReviewedFreeImage(record);
    const fresh = await readModeratedTask('image',s.id);
    if (fresh.status === 'failed') return fail(fresh.error_message || 'generation_failed',422);
    if (fresh.status === 'completed') {
      // Check the persisted verdict as well as task state; never deliver technical-error fallbacks.
      const verdict = await moderationTable('outputs').select('decision').eq('task_id',s.id).maybeSingle();
      if (verdict.error || verdict.data?.decision !== 'allow') return fail('content_moderation_unavailable',503);
      return json({success:true,imageUrl:fresh.generated_image_url,modelId:fresh.model});
    }
    return json({success:true,status:fresh.status,generation_id:s.id},202);
  } catch { return fail('content_moderation_unavailable',503); }
}

export async function generateReviewedFreeImage(req: NextRequest) {
  try {
    const owner = readFreeReviewOwner(req);
    if (!owner) return fail('free_review_session_required',401);
    const form = await req.formData();
    const prompt = String(form.get('prompt') || '').trim();
    const modelId = String(form.get('modelId') || '');
    const aspectRatio = String(form.get('aspectRatio') || '');
    const mode = String(form.get('mode') || '');
    const clientId = req.headers.get('x-generation-request-id');
    if (!clientId || !/^[a-zA-Z0-9_-]{16,100}$/.test(clientId)) return fail('generation_request_id_required');
    if (!prompt || prompt.length>900) return fail('invalid_prompt');
    if (!isConnectedFreeImageModelId(modelId) || !isConnectedFreeImageAspectRatio(aspectRatio) || !isConnectedFreeImageMode(mode)) return fail('invalid_model');
    const file = form.get('image');
    const image = file instanceof File && file.size ? file : null;
    if (mode==='image-editor' && !image) return fail('image_required');
    if (image && (image.size>8*1024*1024 || !['image/png','image/jpeg','image/webp'].includes(image.type))) return fail('invalid_image');
    const imageUrls = image ? [`data:${image.type};base64,${Buffer.from(await image.arrayBuffer()).toString('base64')}`] : [];
    const headers = new Headers(req.headers);
    headers.set('content-type','application/json'); headers.delete('content-length');
    const body = {prompt,model:modelId,aspectRatio,mode,imageUrls,client_request_id:clientId};
    const envelope = new NextRequest(new URL('/api/free-image/generate',req.url), {method:'POST',headers,body:JSON.stringify(body)});
    let refreshedSession: Awaited<ReturnType<typeof getValidHfSession>>['session'] = null;
    const response = await withContentModeration(envelope,'image','huggingface',async(_request,generationId)=>{
      if (!generationId) return fail('content_moderation_unavailable',503);
      const quota = await consumeFreeImageDailyLimit(req.headers.get('cf-connecting-ip')?.trim() || req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown');
      if (!quota.allowed) return fail('daily_limit_exceeded',429);
      const now = new Date().toISOString();
      const record = {uuid:generationId,user_uuid:owner,generated_image_url:'',theme:'AI Generated',elements:prompt,
        status:'processing',credits_used:0,created_at:now,updated_at:now,provider:'huggingface',model:modelId,
        actual_provider:'huggingface',actual_model:modelId,active_external_task_id:generationId,active_attempt_no:1};
      await insertImageGeneration(record);
      let result: Awaited<ReturnType<typeof generateConnectedHfImage>>;
      try {
        const {session,refreshed} = await getValidHfSession(req);
        if (refreshed) refreshedSession=session;
        result = await generateConnectedHfImage({prompt,modelId,aspectRatio,mode,image,accessToken:session?.accessToken});
      } catch {
        await updateImageGeneration(generationId,{status:'failed',error_message:'generation_failed',updated_at:new Date().toISOString()});
        return fail('generation_failed',502);
      }
      // The original provider URL is only persisted in the private review queue.
      await updateImageGeneration(generationId,{model:result.modelId,provider_error_details:{free_review_candidate:result.imageUrl}});
      await gateImageOutput(record,result.imageUrl,generationId);
      return json({success:true,generation_id:generationId,status:'moderating'});
    },{trustedUserUuid:owner,forceStrict:true});
    if (refreshedSession) await setHfSessionCookie(req,response as NextResponse,refreshedSession);
    return response;
  } catch { return fail('content_moderation_unavailable',503); }
}

export async function recoverReviewedFreeImage(record: any) {
  if (record.provider !== 'huggingface') return;
  if (record.status === 'moderating') { await resumeModeratedOutput(record.uuid); return; }
  if (record.status !== 'processing') return;
  const candidate = record.provider_error_details?.free_review_candidate;
  if (typeof candidate === 'string') { await gateImageOutput(record,candidate,record.uuid); return; }
  if (Date.now()-Date.parse(record.created_at)>10*60_000) {
    const {getSupabaseClient,getTableName} = await import('@/models/db');
    await getSupabaseClient().from(getTableName('image_generations')).update({status:'failed',error_message:'generation_failed',updated_at:new Date().toISOString()})
      .eq('uuid',record.uuid).eq('status','processing');
  }
}
