import { withGenerationSubmission } from './generation-submission';
import { MODERATION_ENABLED } from '@/config/moderation';
import { generationCountryFromHeaders, requiresRegionalImageModeration, imageSafetyErrorForClient, moderateGenerationPrompt, videoBrowserSignalsFromHeaders } from './generation-content-safety';
import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { runModeratedGeneration } from './moderation-context';
import { ensurePublicUrls } from './image-generation-common';
import { getSupabaseClient, getTableName } from '@/models/db';
import { getUserUuid } from '@/services/user';
import { findImageGenerationBatchByUuid } from '@/models/image-generation-batch';
import { ModerationClient, siteUserRef } from '@/.moderation-kit/client.mjs';

export type ModerationKind = 'image' | 'video';
export const INPUT_MODERATION_DEADLINE_MS = 60000;
const table = (suffix: string) => getSupabaseClient().from(getTableName(`moderation_${suffix}`));
const stable = (value: any): string => Array.isArray(value) ? `[${value.map(stable).join(',')}]`
  : value && typeof value === 'object' ? `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${stable(value[k])}`).join(',')}}`
    : JSON.stringify(value);
export const moderationHash = (value: unknown) => createHash('sha256').update(stable(value)).digest('hex');
// Keep recovery/output gating installed even when new-request moderation is disabled.
export const moderationInstalled = () => true;
export const moderationEnforced = () => MODERATION_ENABLED;

export function moderationClient() {
  const baseUrl = process.env.MODERATION_CENTER_URL || 'https://content-moderation-center.zackarygosa.workers.dev';
  const apiKey = process.env.MODERATION_SITE_API_KEY || '';
  if (!baseUrl || !apiKey) throw new Error('moderation_configuration_missing');
  return new ModerationClient({ baseUrl, apiKey, timeoutMs: 8000 });
}
export async function moderationRpc(name: string, args: Record<string, unknown>) {
  const { data, error } = await getSupabaseClient().rpc(getTableName(`moderation_${name}`), args);
  if (error) throw new Error(`moderation_database_${error.code || 'error'}`);
  return data;
}
export async function moderationSubmission(id: string) {
  const { data, error } = await table('submissions').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error('moderation_database_unavailable');
  return data;
}
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const pending = () => json({ success: false, error: 'moderation_pending', retry_after_ms: 2000 }, 202);

/** Durable idempotent envelope. Only one claimant enters the existing charge /
 * provider submission path. Unknown outcomes never invoke that path again.
 */
export async function withContentModeration(
  req: NextRequest, kind: ModerationKind, provider: string,
  generate: (request: NextRequest, generationId?: string) => Promise<Response>,
  options: { trustedUserUuid?: string; forceStrict?: boolean; regionalOnly?: boolean } = {},
) {
  try {
    const user = options.trustedUserUuid || await getUserUuid();
    const regionalStrict = kind === 'image' && (options.forceStrict === true || requiresRegionalImageModeration(
      generationCountryFromHeaders(req.headers), videoBrowserSignalsFromHeaders(req.headers)));
    if (!user) return json({ success: false, error: 'authentication_required' }, 401);
    if (!moderationInstalled()) return await withGenerationSubmission(req, user, kind, generate);
    let body: any;
    try { body = await req.clone().json(); } catch { return json({ success: false, error: 'invalid_request_body' }, 400); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ success: false, error: 'invalid_request_body' }, 400);
    if (body.user_uuid && body.user_uuid !== user) return json({success:false,error:'user_uuid_mismatch'},403);
    if (typeof body.prompt === 'string' && (!options.regionalOnly || regionalStrict || !process.env.MODERATION_SITE_API_KEY?.trim())) {
      const safety = moderateGenerationPrompt(body.prompt, kind, generationCountryFromHeaders(req.headers),
        videoBrowserSignalsFromHeaders(req.headers));
      if (!safety.allowed) return json({ success: false, error: kind === 'image' ? imageSafetyErrorForClient(safety.error) : safety.error,
        moderation_error: safety.error }, 400);
    }
    const clientId = req.headers.get('x-generation-request-id') || body.client_request_id;
    const externalCenterConfigured = Boolean(
      process.env.MODERATION_SITE_API_KEY?.trim() &&
      process.env.MODERATION_USER_HASH_KEY?.trim()
    );
    if (!externalCenterConfigured || ((options.regionalOnly || !moderationEnforced()) && !regionalStrict)) {
      // Drain bypasses NEW requests only. An existing retry must keep its
      // original idempotency envelope, not submit a second provider task.
      if (!clientId) return generate(req);
      const { data: existing, error: drainError } = await table('submissions').select('id')
        .eq('user_uuid', user).eq('client_request_id', clientId).maybeSingle();
      if (drainError) throw new Error('moderation_database_unavailable');
      if (!existing) return await withGenerationSubmission(req, user, kind, generate);
    }
    if (!clientId || !/^[a-zA-Z0-9_-]{16,100}$/.test(clientId)) return json({ success: false, error: 'generation_request_id_required' }, 400);
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    if (Array.from(prompt).length > 20000) return json({ success: false, error: 'invalid_prompt' }, 400);
    const images = Array.isArray(body.imageUrls) ? body.imageUrls : (body.imageUrl || body.image_url || body.image) ? [body.imageUrl || body.image_url || body.image] : [];
    if (images.length > 10 || images.some((x: unknown) => typeof x !== 'string')) return json({ success: false, error: 'invalid_image_url' }, 400);
    // Existing audio functionality is preserved; the center reviews only text/images.
    if (!prompt && !images.length) return json({ success: false, error: 'prompt_or_image_required' }, 400);
    const endpoint = req.nextUrl.pathname;
    const hash = moderationHash({ endpoint, body });
    let businessId = `request:${clientId}`;
    let count = 1;
    if (body.batch_id) {
      const batch = await findImageGenerationBatchByUuid(body.batch_id);
      if (!batch || batch.user_uuid !== user || (prompt && batch.prompt?.trim() !== prompt) || !Number.isInteger(body.batch_index)
        || body.batch_index < 1 || body.batch_index > batch.output_count) return json({ success: false, error: 'invalid_batch' }, 400);
      businessId = `batch:${batch.uuid}`;
      count = batch.output_count;
    }
    // Include authenticated identity; caller-controlled request IDs cannot merge users' analytics.
    const userRef = await siteUserRef('affinitystudio', user, process.env.MODERATION_USER_HASH_KEY || '');
    businessId = `${userRef.slice(0, 24)}:${businessId}`;
    const context = { generator_type: kind, generation_provider: provider,
      generation_model: String(body.modelType || body.sourceModelId || body.display_model || body.model || 'site-selected'),
      requested_output_count: count, regional_strict: regionalStrict };
    // UUID image requests use the same task identity with or without review.
    // A retry whose regional signals change must not reserve a second generation.
    const requestTaskId = kind === 'image' && /^[a-f0-9]{8}-[a-f0-9]{4}-[1-5][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(clientId) ? clientId : undefined;
    const { error: insertError } = await table('submissions').upsert({ ...(requestTaskId ? {id:requestTaskId} : {}), user_uuid: user, client_request_id: clientId,
      payload_hash: hash, kind, endpoint, business_request_id: businessId, user_ref: userRef, context },
      { onConflict: 'user_uuid,client_request_id', ignoreDuplicates: true });
    if (insertError) throw new Error('moderation_database_unavailable');
    const { data: s, error } = await table('submissions').select('*').eq('user_uuid', user).eq('client_request_id', clientId).single();
    if (error || !s) throw new Error('moderation_database_unavailable');
    if (s.payload_hash !== hash) return json({ success: false, error: 'generation_request_conflict' }, 409);
    if (s.response_json) return json(s.response_json, s.response_status);
    if (s.status === 'submitting') {
      const taskTable = kind === 'image' ? 'image_generations' : 'video_tasks';
      const taskKey = kind === 'image' ? 'uuid' : 'id';
      const { data: task, error: lookupError } = await getSupabaseClient().from(getTableName(taskTable))
        .select('status').eq(taskKey, s.id).eq('user_uuid', user).maybeSingle();
      if (lookupError) throw new Error('moderation_database_unavailable');
      if (task) return json({ success: true, generation_id: kind === 'image' ? s.id : undefined, task_id: s.id, taskId: s.id, status: task.status });
      // Do not resubmit after a process died between reservation and insertion.
      if (Date.now() - Date.parse(s.updated_at) > 180000) return json({ success: false, error: 'generation_submission_unresolved' }, 503);
      return pending();
    }
    // Persist normalized URLs once so retries use an identical moderation body.
    if (!s.input_payload) {
      const urls = await ensurePublicUrls(images, user, 'moderation-inputs');
      if (urls.length !== images.length) throw new Error('moderation_input_upload_failed');
      const payload = { prompt, urls };
      const { error: saved } = await table('submissions').update({ input_payload: payload }).eq('id', s.id).is('input_payload', null);
      if (saved) throw new Error('moderation_database_unavailable');
      const fresh = await moderationSubmission(s.id);
      s.input_payload = fresh.input_payload;
    }
    const input = { business_request_id: s.business_request_id, stage: 'input', policy: 'ai-generation-default',
      subject: { user_ref: s.user_ref }, context: s.context,
      items: [...(s.input_payload.prompt ? [{ id: 'prompt', type: 'text', text: s.input_payload.prompt }] : []), ...s.input_payload.urls.map((url: string, n: number) => ({ id: `image-${n}`, type: 'image', url }))] };
    // Explicit policy blocks stop generation; moderation infrastructure failures
    // fail open through the same atomic claim to preserve idempotency.
    let assessment: { id: string | null; decision: 'allow' | 'block' | 'error' | null };
    let failOpenReason: 'transport' | 'deadline' | null = null;
    try {
      const client = moderationClient();
      assessment = s.input_moderation_id ? await client.get(s.input_moderation_id)
        : await client.submit(input, `affinitystudio-input:${moderationHash(input)}${s.context?.review_attempt ? `:${s.context.review_attempt}` : ""}`);
    } catch {
      failOpenReason = 'transport';
      assessment = { id: s.input_moderation_id || null, decision: 'error' };
    }
    const createdAt = Date.parse(s.created_at);
    if (s.context?.regional_strict !== true && assessment.decision === null && Number.isFinite(createdAt)
      && Date.now() - createdAt >= INPUT_MODERATION_DEADLINE_MS) {
      assessment = { id: assessment.id, decision: 'error' };
      failOpenReason = 'deadline';
    }
    const { error: saveError } = await table('submissions').update({ input_moderation_id: assessment.id,
      input_decision: assessment.decision, updated_at: new Date().toISOString() }).eq('id', s.id).eq('status', 'checking');
    if (saveError) throw new Error('moderation_database_unavailable');
    if (assessment.decision === null) {
      if (s.context?.regional_strict === true && Number.isFinite(createdAt) && Date.now()-createdAt>=INPUT_MODERATION_DEADLINE_MS) {
        return json({success:false,error:'content_moderation_unavailable',retry_after_ms:2000},503);
      }
      return pending();
    }
    if (assessment.decision === 'block') {
      const response = { success: false, error: 'content_moderation_blocked' };
      await moderationRpc('finish_input', { p_id: s.id, p_moderation_id: assessment.id, p_decision: assessment.decision,
        p_response: response, p_status: 422 });
      await flushModerationOutbox(2).catch(() => undefined);
      return json(response, 422);
    }
    if (assessment.decision === 'error' && s.context?.regional_strict === true) {
      // Keep the idempotency envelope. No credits or provider calls before allow.
      const terminalError = failOpenReason !== 'transport' && Boolean(assessment.id);
      const retryContext = terminalError ? {...s.context,review_attempt:(s.context?.review_attempt || 0)+1} : s.context;
      const reset = await table('submissions').update({input_moderation_id:terminalError ? null : assessment.id,context:retryContext}).eq('id',s.id).eq('status','checking');
      if (reset.error) throw new Error('moderation_database_unavailable');
      return json({ success: false, error: 'content_moderation_unavailable', retry_after_ms: 2000 }, 503);
    }
    if (assessment.decision === 'error') {
      console.warn(`[Moderation] input_gate_fail_open:${failOpenReason || 'assessment'}`);
    }
    const claimDecision = assessment.decision === 'allow' ? 'allow' : 'error';
    const { data: claim, error: claimError } = await table('submissions').update({ status: 'submitting', updated_at: new Date().toISOString() })
      .eq('id', s.id).eq('status', 'checking').eq('input_decision', claimDecision).select('id').maybeSingle();
    if (claimError) throw new Error('moderation_database_unavailable');
    if (!claim) return pending();
    const response = await runModeratedGeneration(s.id, () => generate(req, s.id));
    const result = await response.clone().json();
    const { error: finishError } = await table('submissions').update({ status: 'finished', response_json: result,
      response_status: response.status, input_payload: null, updated_at: new Date().toISOString() }).eq('id', s.id).eq('status', 'submitting');
    if (finishError) throw new Error('moderation_database_unavailable');
    return response;
  } catch {
    // No provider response, prompt, credentials or media URL in diagnostics.
    console.error('[Moderation] input_gate_unavailable');
    return json({ success: false, error: 'content_moderation_unavailable' }, 503);
  }
}

export async function flushModerationOutbox(limit = 20) {
  const { data, error } = await table('outbox').select('*').is('sent_at', null).order('created_at').limit(limit);
  if (error) throw new Error('moderation_outbox_unavailable');
  for (const row of data || []) {
    try {
      await moderationClient().reportOutcome(row.event, `affinitystudio:${row.id}`);
      const { error: saved } = await table('outbox').update({ sent_at: new Date().toISOString() }).eq('id', row.id);
      if (saved) throw saved;
    } catch { console.warn('[Moderation] receipt_retry_pending'); }
  }
  return data?.length || 0;
}

export { table as moderationTable };
