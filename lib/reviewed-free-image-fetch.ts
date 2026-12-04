import { videoBrowserSignalHeaders } from './video-browser-signal-headers';

const pendingRequests = new Map<string,string>();
async function formFingerprint(form: FormData) {
  const values: unknown[] = [];
  for (const [key,value] of form.entries()) {
    if (typeof value === 'string') values.push([key,value]);
    else {
      const digest=await crypto.subtle.digest('SHA-256',await value.arrayBuffer());
      values.push([key,value.type,Array.from(new Uint8Array(digest))]);
    }
  }
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(values)));
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}
export async function generateReviewedFreeImage(form: FormData) {
  const key=`affinitystudio:free-review:${await formFingerprint(form)}`;
  let saved: string | null = null;
  try { saved=sessionStorage.getItem(key); } catch {}
  const clientId = saved || pendingRequests.get(key) || crypto.randomUUID();
  pendingRequests.set(key,clientId);
  try { sessionStorage.setItem(key,clientId); } catch {}
  const finish=()=>{pendingRequests.delete(key);try {sessionStorage.removeItem(key);} catch {}};
  const headers = {...videoBrowserSignalHeaders(), 'x-generation-request-id':clientId};
  const deadline = Date.now() + 6 * 60_000;
  let submitted = false;
  while (Date.now() < deadline) {
    let response: Response;
    try {
      response = submitted
        ? await fetch(`/api/free-image/status?client_request_id=${encodeURIComponent(clientId)}`,{headers,cache:'no-store'})
        : await fetch('/api/free-image/generate',{method:'POST',headers,body:form});
    } catch {
      // Unknown outcome: query ownership-bound state, never create another request.
      submitted = true;
      await new Promise(resolve=>setTimeout(resolve,2000));
      continue;
    }
    const data = await response.json();
    if (data.success && typeof data.imageUrl==='string') { finish(); return data as {imageUrl:string;modelId:string}; }
    if (data.error==='moderation_pending') {
      // Pending input has not generated; resubmit the SAME envelope to poll assessment.
      submitted = false;
    } else if (data.success && data.generation_id) {
      submitted = true;
    } else {
      if ([400,422,429].includes(response.status) || data.error==='generation_failed') finish();
      throw new Error(data.error || 'generation_failed');
    }
    await new Promise(resolve=>setTimeout(resolve,2000));
  }
  throw new Error('content_moderation_unavailable');
}
