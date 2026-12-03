import { createHmac, timingSafeEqual } from "node:crypto";
import type { FaceSwapProvider } from "./catalog.ts";
function token(id:string,attempt:number,provider:FaceSwapProvider) {
  const secret=process.env.IMAGE_WEBHOOK_SIGNING_SECRET?.trim() || process.env.REPLICATE_API_TOKEN?.trim();
  if(!secret) throw Error("image_webhook_secret_missing");
  return createHmac("sha256",secret).update(`face-swap:v1:${id}:${attempt}:${provider}`).digest("hex");
}
export function callbackUrl(id:string,attempt:number,provider:FaceSwapProvider) {
  const base=process.env.NEXT_PUBLIC_WEB_URL || process.env.NEXT_PUBLIC_BASE_URL || process.env.NEXT_PUBLIC_APP_URL;
  if(!base) throw Error("public_web_url_missing");
  const url=new URL("/api/face-swap/webhook/",base);
  if(url.protocol!=="https:" || url.username || url.password) throw Error("public_web_url_invalid");
  url.search=new URLSearchParams({id,attempt:String(attempt),provider,token:token(id,attempt,provider)}).toString();
  return url.toString();
}
export function verifyCallback(url:URL) {
  const id=url.searchParams.get("id") || "";
  const attempt=Number(url.searchParams.get("attempt"));
  const provider=url.searchParams.get("provider");
  const actual=url.searchParams.get("token") || "";
  if(!/^[a-f0-9-]{36}$/i.test(id) || ![1,2,3].includes(attempt) || (provider!=="wavespeed" && provider!=="replicate") || !/^[a-f0-9]{64}$/.test(actual)) return null;
  try {
    const expected=token(id,attempt,provider);
    return timingSafeEqual(Buffer.from(actual),Buffer.from(expected)) ? {id,attempt,provider:provider as FaceSwapProvider} : null;
  } catch { return null; }
}
