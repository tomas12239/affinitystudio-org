import 'server-only';
import { NextRequest, NextResponse } from 'next/server';
import { getUserUuid } from '@/services/user';
import { getSupabaseClient, getTableName } from '@/models/db';
import { imageSubmissionEndpoints, videoSubmissionEndpoints } from './generation-recovery-endpoints';
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } });
/** Recovery never creates a task, charges, refunds, or calls a provider. */
export async function lookupGenerationSubmission(request: NextRequest, kind: 'image'|'video') {
 try {
  const user = await getUserUuid();
  if (!user) return json({error:'authentication_required'},401);
  const requestId = request.nextUrl.searchParams.get('requestId') || '';
  const endpoint = (request.nextUrl.searchParams.get('endpoint') || '').replace(/\/$/, '');
  if (!/^[a-zA-Z0-9_-]{16,100}$/.test(requestId) || !(kind === 'image' ? imageSubmissionEndpoints : videoSubmissionEndpoints).has(endpoint)) return json({error:'invalid_request'},400);
  const db = getSupabaseClient();
  if(kind === 'video') {
   const {data:direct,error} = await db.from(getTableName('video_tasks')).select('id,status').eq('user_uuid',user)
    .contains('request_params',{clientSubmission:{requestId,endpoint}}).limit(2);
   if(error)return json({error:'lookup_unavailable'},503);
   if(direct?.length>1)return json({error:'ambiguous_submission'},409);
   if(direct?.length===1)return json({found:true,responseStatus:200,response:{success:true,task_id:direct[0].id,taskId:direct[0].id,status:direct[0].status}});
  }
  for (const table of ['generation_submissions', 'moderation_submissions']) {
   const {data:s,error} = await db.from(getTableName(table)).select('id,response_json,response_status')
    .eq('user_uuid',user).eq('client_request_id',requestId).eq('kind',kind).eq('endpoint',endpoint).maybeSingle();
   if (error) return json({error:'lookup_unavailable'},503);
   if (!s) continue;
   if (s.response_json && Number.isInteger(s.response_status)) {
    return json({found:true,response:s.response_json,responseStatus:s.response_status});
   }
   const key = kind === 'image' ? 'uuid' : 'id';
   const {data:task,error:taskError} = await db.from(getTableName(kind === 'image' ? 'image_generations' : 'video_tasks'))
    .select(`${key},status`).eq(key,s.id).eq('user_uuid',user).maybeSingle();
   if (taskError) return json({error:'lookup_unavailable'},503);
   if (task) return json({found:true,responseStatus:200,response:{success:true,taskId:s.id,task_id:s.id,...(kind === 'image' ? {generation_id:s.id} : {}),status:task.status}});
   return json({found:false},202);
  }
  return json({found:false},202);
 } catch { return json({error:'lookup_unavailable'},503); }
}
