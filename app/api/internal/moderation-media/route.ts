import { NextRequest } from 'next/server';
import { moderationTable } from '@/lib/content-moderation';
import { verifyModerationMedia, readModerationMedia } from '@/lib/moderation-media';
export const runtime='nodejs';
export async function GET(req: NextRequest) {
  try {
    const auth=verifyModerationMedia(req.nextUrl);
    if (!auth) return new Response(null,{status:404});
    const {data,error}=await moderationTable('outputs').select('candidate,deadline_at').eq('task_id',auth.id).eq('revision',auth.revision).eq('done',false).maybeSingle();
    if(error||!data||Date.parse(data.deadline_at)<=Date.now()) return new Response(null,{status:404});
    const image=await readModerationMedia(data.candidate);
    return new Response(new Uint8Array(image.bytes),{headers:{'Content-Type':image.type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  } catch { return new Response(null,{status:404}); }
}
