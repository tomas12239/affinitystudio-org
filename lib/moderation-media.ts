import { createHmac, timingSafeEqual } from 'node:crypto';

const secret = () => {
  const value = process.env.MODERATION_RECOVERY_KEY;
  if (!value || value.length < 32) throw new Error('moderation_media_key_missing');
  return value;
};
const signature = (id: string, revision: string, expires: number) =>
  createHmac('sha256', secret()).update(JSON.stringify([id, revision, expires])).digest('hex');
export function moderationMediaUrl(id: string, revision: string, expires: number) {
  const origin = new URL(process.env.NEXT_PUBLIC_WEB_URL || 'https://www.affinitystudio.org');
  if (origin.protocol !== 'https:') throw new Error('moderation_media_origin_invalid');
  const url = new URL('/api/internal/moderation-media/', origin);
  url.search = new URLSearchParams({id, revision, expires:String(expires), token:signature(id, revision, expires)}).toString();
  return url.href;
}
export function verifyModerationMedia(url: URL) {
  const id=url.searchParams.get('id')||'', revision=url.searchParams.get('revision')||'';
  const expires=Number(url.searchParams.get('expires')), token=url.searchParams.get('token')||'';
  if (!/^[a-f0-9-]{36}$/.test(id)||!/^[a-f0-9]{64}$/.test(revision)||!Number.isSafeInteger(expires)||expires<=Date.now()||!/^[a-f0-9]{64}$/.test(token)) return null;
  if (!timingSafeEqual(Buffer.from(token), Buffer.from(signature(id,revision,expires)))) return null;
  return {id,revision};
}
export function decodeModerationImage(value: string) {
  const match=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if (!match || value.length>16*1024*1024) throw new Error('invalid_inline_moderation_image');
  return {type:match[1],bytes:Buffer.from(match[2],'base64')};
}

// Replicate output URLs can require provider authentication. Expose only the
// stored candidate through an expiring signed review URL, never the API token.
export async function readModerationMedia(candidate: {originalUrl:string;provider:string}) {
  if (candidate.originalUrl.startsWith('data:')) return decodeModerationImage(candidate.originalUrl);
  const url = new URL(candidate.originalUrl);
  if (!['replicate','gatehub'].includes(candidate.provider) || url.protocol !== 'https:' || url.username || url.password
    || url.port || !(url.hostname === 'replicate.delivery' || url.hostname.endsWith('.replicate.delivery'))) {
    throw new Error('unsupported_private_media_source');
  }
  const maxBytes=(candidate.provider === 'gatehub' ? 100 : 30)*1024*1024;
  const response = await fetch(url, {redirect:'manual', signal:AbortSignal.timeout(20000),
    headers:process.env.REPLICATE_API_TOKEN ? {Authorization:`Bearer ${process.env.REPLICATE_API_TOKEN}`} : {}});
  const type = (response.headers.get('content-type') || '').split(';')[0];
  if (!response.ok || !['image/png','image/jpeg','image/webp'].includes(type) || !response.body
    || Number(response.headers.get('content-length') || 0)>maxBytes) throw new Error('invalid_private_media');
  const reader=response.body.getReader(); const parts:Uint8Array[]=[];let size=0;
  try { while(true) { const {done,value}=await reader.read();if(done)break;
    size+=value.byteLength;if(size>maxBytes)throw new Error('private_media_too_large');parts.push(value);
  }} finally {await reader.cancel();}
  if(!size)throw new Error('empty_private_media');
  return {type,bytes:Buffer.concat(parts)};
}
