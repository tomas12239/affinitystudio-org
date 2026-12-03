import { moderatedGenerationFetch } from './moderated-generation-fetch';
import { imageSubmissionEndpoints, videoSubmissionEndpoints } from './generation-recovery-endpoints';
export type PendingGeneration = {id:string;endpoint:string;kind:'image'|'video';owner:string};
const active = new Set<string>();
const key = (owner:string) => `generation-recovery:v1:${owner}`;
export function pendingGenerations(owner:string, includeActive = true):PendingGeneration[] {
 try { const rows=JSON.parse(sessionStorage.getItem(key(owner)) || '[]'); return Array.isArray(rows) ? rows.filter(r=>r.owner===owner && (includeActive || !active.has(r.id)) && typeof r.id==='string' && (imageSubmissionEndpoints.has(r.endpoint)||videoSubmissionEndpoints.has(r.endpoint))) : []; } catch { return []; }
}
function save(owner:string, rows:PendingGeneration[]) {
 try { sessionStorage.setItem(key(owner),JSON.stringify(rows)); } catch {}
 if(typeof window!=='undefined') window.dispatchEvent(new Event('generation-recovery-changed'));
}
export function forgetGeneration(record:PendingGeneration) {save(record.owner,pendingGenerations(record.owner).filter(r=>r.id!==record.id));}
/** Persist identity before POST. An unresolved request is never silently resubmitted. */
export async function pendingGenerationFetch(url:string, init:RequestInit, owner?:string):Promise<Response> {
 const kind=imageSubmissionEndpoints.has(url)?'image':videoSubmissionEndpoints.has(url)?'video':null;
 if(!owner || !kind) return moderatedGenerationFetch(url,init);
 if(pendingGenerations(owner).some(r=>r.kind===kind)) throw new Error('generation_submission_unresolved');
 const headers=new Headers(init.headers);
 let bodyId:string|undefined;try{bodyId=typeof init.body==='string'?JSON.parse(init.body).client_request_id:undefined;}catch{}
 const record:PendingGeneration={id:headers.get('x-generation-request-id')||bodyId||crypto.randomUUID(),endpoint:url,kind,owner};
 headers.set('x-generation-request-id',record.id);
 active.add(record.id);
 save(owner,[...pendingGenerations(owner),record]);
 try {
 const response=await moderatedGenerationFetch(url,{...init,headers});
 const result=await response.clone().json().catch(()=>null);
 const received=result && (result.generation_id || result.task_id || result.taskId);
 if(received || (response.status===200 && result?.success===false && result.error) || (response.status>=400 && response.status<500 && result)) forgetGeneration(record);
 return response;
 } finally {active.delete(record.id);if(typeof window!=='undefined')window.dispatchEvent(new Event('generation-recovery-changed'));}
}
