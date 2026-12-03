import { moderationMediaUrl, readModerationMedia } from './moderation-media';
import { newStorage } from './storage';
import { getSupabaseClient, getTableName } from '@/models/db';
import { downloadAndUploadToR2 } from '@/lib/image-generation-common';
import { downloadAndUploadVideoToR2 } from '@/lib/video-generation-common';
import { moderationInstalled, moderationSubmission, moderationRpc, moderationTable,
  moderationClient, moderationHash, flushModerationOutbox, ModerationKind } from './content-moderation';

export type OutputCandidate = { originalUrl: string; provider: string; model: string;
  externalTaskId: string; attemptNo: number; apiFamily?: string; costTime?: number };

export async function gateModeratedOutput(kind: ModerationKind, taskId: string, candidate: OutputCandidate) {
  if (!moderationInstalled()) return false;
  if (!/^[a-f0-9-]{36}$/i.test(taskId)) return false; // Pre-rollout tool IDs are not moderation UUIDs.
  const submission = await moderationSubmission(taskId);
  if (!submission) return false; // Explicit legacy: created before input-gate rollout.
  if (submission.kind !== kind) throw new Error('moderation_kind_mismatch');
  const claimed = await moderationRpc('claim_output', { p_task_id: taskId, p_candidate: candidate,
    p_revision: moderationHash(candidate) });
  if (!claimed) throw new Error('moderation_output_claim_pending');
  await resumeModeratedOutput(taskId);
  return true;
}

export async function resumeModeratedOutput(taskId: string) {
  const owner = crypto.randomUUID();
  const now = new Date().toISOString();
  const { data: output, error } = await moderationTable('outputs').update({ lease_owner: owner,
    lease_until: new Date(Date.now() + 120000).toISOString() }).eq('task_id', taskId).eq('done', false)
    .or(`lease_until.is.null,lease_until.lt.${now}`).select('*').maybeSingle();
  if (error) throw new Error('moderation_output_lease_failed');
  if (!output) return;
  try {
    const s = await moderationSubmission(taskId);
    if (!s) throw new Error('moderation_submission_missing');
    let decision: 'allow' | 'block' | 'error' | null = null;
    let failOpenReason: 'transport' | 'assessment' | 'deadline' | null = null;
    let assessmentId: string | null = output.moderation_id;
    if (Date.now() >= Date.parse(output.deadline_at)) {
      decision = 'error';
      failOpenReason = 'deadline';
    } else {
      const request = { business_request_id: s.business_request_id, stage: 'output',
        output_id: taskId, output_revision: output.revision, policy: 'ai-generation-default',
        subject: { user_ref: s.user_ref },
        context: { ...s.context, generation_provider: output.candidate.provider, generation_model: output.candidate.model },
        items: [{ id: 'output', type: output.kind, url: (output.candidate.originalUrl.startsWith('data:') || output.candidate.provider === 'replicate' || output.candidate.provider === 'gatehub' && /^https:\/\/([a-zA-Z0-9-]+\.)*replicate\.delivery\//.test(output.candidate.originalUrl))
          ? moderationMediaUrl(taskId, output.revision, Date.parse(output.deadline_at)) : output.candidate.originalUrl }] };
      try {
        const client = moderationClient();
        const assessment = assessmentId ? await client.get(assessmentId)
          : await client.submit(request, `affinitystudio-output:${taskId}:${output.revision}`);
        assessmentId = assessment.id;
        decision = assessment.decision;
      } catch {
        decision = 'error';
        failOpenReason = 'transport';
      }
      const { error: saveError } = await moderationTable('outputs').update({ moderation_id: assessmentId })
        .eq('task_id', taskId).eq('lease_owner', owner);
      if (saveError) throw new Error('moderation_output_save_failed');
    }
    if (decision === null) return;
    let url: string | null = null;
    if (decision !== 'block' && !(decision === 'error' && s.context?.regional_strict === true)) {
      if (decision === 'error') {
        console.warn(`[Moderation] output_gate_fail_open:${failOpenReason || 'assessment'}`);
      }
      // Explicit blocks remain private. Approved results and technical-error
      // fallbacks use the same controlled delivery path.
      url = output.candidate.originalUrl;
      try {
        if (output.kind === 'image') {
          const stored = output.candidate.provider === 'gatehub' ? await (async()=>{
            const {storeImageHubOutput}=await import('./image-hub-assets');
            const record=await readModeratedTask('image',taskId);
            return storeImageHubOutput(record,url!);
          })() : (url!.startsWith('data:') || output.candidate.provider === 'replicate') ? await (async()=>{
            const media=await readModerationMedia(output.candidate);
            return newStorage().uploadFile({body:media.bytes,key:`generated-images/${s.user_uuid}/${taskId}.${media.type.split('/')[1]}`,contentType:media.type});
          })() : await downloadAndUploadToR2(url!, s.user_uuid, taskId);
          if (stored?.url) url = stored.url;
        } else url = await downloadAndUploadVideoToR2(url!, s.user_uuid, taskId);
      } catch { console.warn('[Moderation] approved_asset_copy_failed'); }
      if (!url?.startsWith('https://') || (['replicate', 'gatehub'].includes(output.candidate.provider) && url === output.candidate.originalUrl)) throw new Error('deliverable_media_storage_pending');
    }
    await moderationRpc('finish_output', { p_task_id: taskId, p_owner: owner,
      p_decision: decision, p_moderation_id: assessmentId, p_url: url });
    await flushModerationOutbox(3).catch(() => undefined);
  } catch {
    // Retain quarantine and candidate. Browser polling or the server sweep recovers it.
    console.error('[Moderation] output_recovery_pending');
  } finally {
    await moderationTable('outputs').update({ lease_owner: null, lease_until: null,
      next_poll_at: new Date(Date.now()+15000).toISOString() }).eq('task_id', taskId).eq('lease_owner', owner);
  }
}

export async function recoverModeratedOutputs() {
  // GRSAI has no callback. Continue only newly moderated image tasks through
  // the site's existing leased polling/fallback path when the browser closes.
  const images = await moderationRpc('pending_images', {});
  const { syncImageGenerationStatus } = await import('./image-generation-status');
  const { recoverReplicateModeration } = await import('./moderation-provider-recovery');
  const { recoverReviewedFreeImage } = await import('./free-image-reviewed');
  for (let i=0; i<(images || []).length; i+=3) {
    await Promise.all(images.slice(i,i+3).map((record:any)=>
      (record.provider==='huggingface' ? recoverReviewedFreeImage(record) : (record.actual_provider||record.provider)==='replicate'||record.replicate_prediction_id
        ? recoverReplicateModeration(record) : syncImageGenerationStatus(record))
        .catch(()=>console.warn('[Moderation] provider_poll_retry_pending'))));
  }
  // A checking row has not charged credits or submitted to a generation
  // provider. Removing an abandoned envelope lets a later retry start cleanly.
  const cutoff = new Date(Date.now() - 3600000).toISOString();
  const { data: abandoned, error: expireError } = await moderationTable('submissions').delete()
    .eq('status','checking').lt('updated_at',cutoff).select('id');
  if (expireError) throw new Error('moderation_input_cleanup_failed');
  const { error: clearError } = await moderationTable('submissions').update({input_payload:null})
    .eq('status','submitting').lt('updated_at',cutoff);
  if (clearError) throw new Error('moderation_input_cleanup_failed');
  const { data, error } = await moderationTable('outputs').select('task_id').eq('done', false)
    .lte('next_poll_at',new Date().toISOString()).order('next_poll_at').limit(15);
  if (error) throw new Error('moderation_recovery_unavailable');
  // Bounded concurrency; each row also owns a durable lease.
  for (let i = 0; i < (data || []).length; i += 3) {
    await Promise.all(data!.slice(i, i + 3).map(row => resumeModeratedOutput(row.task_id)));
  }
  await flushModerationOutbox();
  return { examined: data?.length || 0, expired_inputs: abandoned?.length || 0 };
}

export async function readModeratedTask(kind: ModerationKind, id: string) {
  const { data, error } = await getSupabaseClient().from(getTableName(kind === 'image' ? 'image_generations' : 'video_tasks'))
    .select('*').eq(kind === 'image' ? 'uuid' : 'id', id).single();
  if (error) throw new Error('moderation_task_read_failed');
  return data;
}

export async function gateImageOutput(record: any, url: string, externalId?: string) {
  return gateModeratedOutput('image',record.uuid,{originalUrl:url,provider:record.actual_provider||record.provider||'unknown',
    model:record.actual_model||record.model||'unknown',attemptNo:record.active_attempt_no||1,
    externalTaskId:externalId||record.active_external_task_id||record.replicate_prediction_id||record.kie_task_id||record.evolink_task_id||record.replicate_task_id||''});
}
export async function gateVideoOutput(record: any, url: string, externalId?: string) {
  return gateModeratedOutput('video',record.id,{originalUrl:url,provider:record.actual_provider||record.provider||'unknown',
    model:record.actual_model_type||record.model_type||'unknown',apiFamily:record.actual_api_family||record.api_family,
    attemptNo:record.active_attempt_no||1,externalTaskId:externalId||record.active_external_task_id||record.kie_task_id||record.replicate_task_id||''});
}
