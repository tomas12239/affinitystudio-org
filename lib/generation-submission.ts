import 'server-only';
import { runGenerationSubmission } from './generation-submission-context';
import { imageSubmissionEndpoints, videoSubmissionEndpoints } from './generation-recovery-endpoints';
import { createHash } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseClient, getTableName } from '@/models/db';

const json = (body: unknown, status = 200) => NextResponse.json(body, {status, headers: {'Cache-Control':'no-store'}});
const stable = (v: any): string => Array.isArray(v) ? `[${v.map(stable).join(',')}]` : v && typeof v === 'object'
  ? `{${Object.keys(v).sort().map(k=>`${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}` : JSON.stringify(v);

// Independent of moderation: reserve a durable identity BEFORE waiting or charging.
// A claimed request is never executed again, even if the process/response is lost.
export async function withGenerationSubmission(req: NextRequest, user: string, kind: 'image'|'video', generate: (req: NextRequest, id?: string)=>Promise<Response>) {
  // Only the audited generation routes participate; preserve other tools.
  if (!(kind === 'image' ? imageSubmissionEndpoints : videoSubmissionEndpoints).has(req.nextUrl.pathname)) return generate(req);
  let body: any;
  try { body = await req.clone().json(); } catch { return json({success:false,error:'invalid_request_body'},400); }
  const clientId = req.headers.get('x-generation-request-id') || body?.client_request_id;
  // Legacy clients without an identity keep their existing behavior.
  if (!clientId) return generate(req);
  if (!clientId || !/^[a-zA-Z0-9_-]{16,100}$/.test(clientId)) return json({success:false,error:'generation_request_id_required'},400);
  const endpoint = req.nextUrl.pathname;
  const hash = createHash('sha256').update(stable({endpoint,body})).digest('hex');
  const db = getSupabaseClient();
  const table = () => db.from(getTableName('generation_submissions'));
  const {error: insertError} = await table().upsert({user_uuid:user,client_request_id:clientId,kind,endpoint,payload_hash:hash},{onConflict:'user_uuid,client_request_id',ignoreDuplicates:true});
  if (insertError) throw new Error('submission_database_unavailable');
  const {data:s,error} = await table().select('*').eq('user_uuid',user).eq('client_request_id',clientId).single();
  if (error || !s) throw new Error('submission_database_unavailable');
  if (s.payload_hash !== hash || s.kind !== kind || s.endpoint !== endpoint) return json({success:false,error:'generation_request_conflict'},409);
  if (s.response_json) return json(s.response_json,s.response_status);
  const {data:claim,error:claimError} = await table().update({state:'running',updated_at:new Date().toISOString()}).eq('id',s.id).eq('state','reserved').select('id').maybeSingle();
  if (claimError) throw new Error('submission_database_unavailable');
  if (!claim) return json({success:false,error:'generation_submission_pending'},202);
  const response = await runGenerationSubmission(s.id, () => generate(req,s.id));
  const result = await response.clone().json();
  const {error:finishError} = await table().update({state:'finished',response_json:result,response_status:response.status,updated_at:new Date().toISOString()}).eq('id',s.id).eq('state','running');
  if (finishError) throw new Error('submission_database_unavailable');
  return response;
}
