import type { ImageGeneration } from '@/types/image-generation';
import { getSupabaseClient, getTableName } from '@/models/db';
import { findImageGenerationByUuid } from '@/models/image-generation';
import { failImageGenerationAndRefundOnce, reconcileImageGenerationRefund } from '@/lib/image-generation-finalizer';
import { storeImageHubOutput } from '@/lib/image-hub-assets';
import { createHash } from 'node:crypto';
import { gateImageOutput, resumeModeratedOutput, readModeratedTask } from '@/lib/content-moderation-output';

type Task = { id: string; model: string; status: string; result?: { images?: { url: string }[] }; error?: { code?: string } };
const origin = 'https://internal-ai-hub.zackarygosa.workers.dev';
const table = () => getSupabaseClient().from(getTableName('image_generations'));
export const isImageHubJob = (r: ImageGeneration) => Boolean(r.request_params?.hubModel);
const latest = async (r: ImageGeneration) => await findImageGenerationByUuid(r.uuid) || r;

async function cas(r: ImageGeneration, patch: Record<string, unknown>) {
  const { data, error } = await table().update({ ...patch, updated_at: new Date(Math.max(Date.now(), Date.parse(r.updated_at) + 1)).toISOString() })
    .eq('uuid', r.uuid).eq('status', r.status).eq('updated_at', r.updated_at)
    .eq('request_params->>hubModel', r.request_params!.hubModel!).select('*').maybeSingle();
  if (error) throw error;
  return data as ImageGeneration | undefined;
}

async function request(r: ImageGeneration): Promise<Task> {
  const key = process.env.IMAGE_HUB_API_KEY;
  if (!key) throw Error('image_hub_credentials_missing');
  const p = r.request_params!;
  const id = r.active_external_task_id;
  // Retry an uncertain HTTP admission with the SAME idempotency key and frozen body.
  // Once a hub task ID exists, never submit again, including after rollout rollback.
  const response = await fetch(`${origin}/v1/tasks${id ? '/' + encodeURIComponent(id) : ''}`, {
    method: id ? 'GET' : 'POST', redirect: 'manual', signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json',
      'Idempotency-Key': r.uuid.length <= 113 ? `affinitystudio-image:${r.uuid}` : `affinitystudio-image:${createHash("sha256").update(r.uuid).digest("hex")}` },
    ...(id ? {} : { body: JSON.stringify({ model: p.hubModel, input: {
      prompt: p.generationPrompt || p.prompt, imageUrls: p.publicImageUrls, aspectRatio: p.aspectRatio,
      ...(!p.tool ? { imageSize: p.imageSize } : {}),
      ...(p.tool === "upscayl" ? { scale: p.upscaleScale, faceEnhance: p.faceEnhance } : {}),
    } }) }),
  });
  if (!response.ok) throw Error(`image_hub_http_${response.status}`);
  const task = await response.json() as Task;
  if (!task.id || task.model !== p.hubModel || (id && task.id !== id) ||
      !['queued', 'submitting', 'pending', 'succeeded', 'failed', 'unknown'].includes(task.status))
    throw Error('image_hub_invalid_response');
  return task;
}

// Tool endpoints release this barrier only after their concurrency guard.
export async function admitImageHub(r: ImageGeneration) {
  if (r.request_params?.hubAdmissionReady === false) {
    r = await cas(r, {request_params: {...r.request_params, hubAdmissionReady: true}}) || await latest(r);
  }
  return syncImageHub(r);
}

export async function syncImageHub(r: ImageGeneration): Promise<ImageGeneration> {
  if (!isImageHubJob(r)) return r;
  if (r.status === 'moderating') { await resumeModeratedOutput(r.uuid); return readModeratedTask('image', r.uuid); }
  if (r.status === 'failed') { await reconcileImageGenerationRefund(r); return latest(r); }
  if (r.status !== 'processing') return r;
  if (r.request_params?.hubAdmissionReady === false) {
    // No upstream request is possible before admission. Reconcile a crashed
    // endpoint after five minutes with the same atomic version check as admission.
    if (Date.now() - Date.parse(r.updated_at) > 300_000) {
      const failed = await cas(r, {status: 'failed', refund_status: 'pending',
        error_code: 'generation_failed_refunded', provider_error_code: 'hub_admission_incomplete'});
      if (failed) await reconcileImageGenerationRefund(failed);
      return latest(r);
    }
    return r;
  }
  if (r.provider_next_poll_at && Date.parse(r.provider_next_poll_at) > Date.now()) return r;
  const claimed = await cas(r, { actual_provider: 'gatehub', actual_model: r.request_params!.hubModel, provider_next_poll_at: new Date(Date.now() + 120_000).toISOString() });
  if (!claimed) return latest(r);
  let current = claimed;
  try {
    const task = await request(current);
    if (!current.active_external_task_id) {
      const saved = await cas(current, { active_external_task_id: task.id, provider_last_state: task.status });
      if (!saved) return latest(current);
      current = saved;
    }
    if (task.status === 'failed') {
      await failImageGenerationAndRefundOnce({ record: current, errorCode: 'generation_failed_refunded',
        providerCode: task.error?.code || 'image_hub_failed', providerMessage: 'Image hub task failed',
        stage: 'image_hub', externalTaskId: task.id, attemptNo: current.active_attempt_no, fallbackExhausted: true });
      return latest(current);
    }
    if (task.status === 'succeeded') {
      const url = task.result?.images?.[0]?.url;
      if (!url || !url.startsWith('https://')) throw Error('image_hub_result_missing');
      if (await gateImageOutput(current, url, task.id)) return readModeratedTask('image', current.uuid);
      const stored = await storeImageHubOutput(current, url);
      if (!stored?.url) throw Error('image_hub_storage_pending');
      return await cas(current, { status: 'completed', generated_image_url: stored.url, r2_url: stored.url,
        provider_last_state: 'succeeded', provider_next_poll_at: null }) || latest(current);
    }
    // Unknown remains pending for reconciliation, never direct-provider fallback/refund.
    return await cas(current, { provider_last_state: task.status,
      provider_next_poll_at: new Date(Date.now() + 5000).toISOString() }) || latest(current);
  } catch {
    // Transport and delivery errors are recoverable; no new paid job, no premature refund.
    return await cas(current, { provider_last_state: 'hub_reconcile_pending', provider_error_code: 'hub_reconcile_pending',
      provider_error_stage: 'image_hub_query_or_delivery',
      provider_next_poll_at: new Date(Date.now() + 30_000).toISOString() }) || latest(current);
  }
}

export async function recoverImageHubJobs() {
  const { data, error } = await table().select('*').not('request_params->>hubModel', 'is', null)
    .or('status.eq.processing,and(status.eq.failed,refund_status.in.(pending,failed))')
    .or(`provider_next_poll_at.is.null,provider_next_poll_at.lte.${new Date().toISOString()}`).order('updated_at').limit(6);
  if (error) throw error;
  for (let i = 0; i < (data || []).length; i += 3)
    await Promise.all(data!.slice(i, i + 3).map(row => syncImageHub(row)));
  return { examined: data?.length || 0 };
}
