import { createHmac, timingSafeEqual } from "node:crypto";
import type { SelectedImageModel, SelectedImageProvider } from "./catalog";
function token(model:SelectedImageModel,id:string,attempt:number,provider:SelectedImageProvider) {
  const secret=process.env.IMAGE_WEBHOOK_SIGNING_SECRET?.trim() || process.env.KIE_API_KEY?.trim();
  if(!secret) throw Error("image_webhook_secret_missing");
  return createHmac("sha256",secret).update(`selected-image:v1:${model}:${id}:${attempt}:${provider}`).digest("hex");
}
export function callbackUrl(model:SelectedImageModel,id:string,attempt:number,provider:SelectedImageProvider) {
  const base=process.env.NEXT_PUBLIC_WEB_URL || process.env.NEXT_PUBLIC_BASE_URL || process.env.NEXT_PUBLIC_APP_URL;
  if(!base) throw Error("public_web_url_missing");
  const url=new URL(`/api/${model}/webhook/`,base);
  url.search=new URLSearchParams({id,attempt:String(attempt),provider,token:token(model,id,attempt,provider)}).toString();
  return url.toString();
}
export function verifyCallback(model:SelectedImageModel,url:URL) {
  const id=url.searchParams.get("id") || "";
  const attempt=Number(url.searchParams.get("attempt"));
  const provider=url.searchParams.get("provider");
  const actual=url.searchParams.get("token") || "";
  if(!/^[a-f0-9-]{36}$/i.test(id) || ![1,2,3].includes(attempt) || (provider!=="kie" && provider!=="runware") || !/^[a-f0-9]{64}$/.test(actual)) return null;
  try {
    const expected=token(model,id,attempt,provider);
    return timingSafeEqual(Buffer.from(actual),Buffer.from(expected)) ? {id,attempt,provider:provider as SelectedImageProvider} : null;
  } catch { return null; }
}
