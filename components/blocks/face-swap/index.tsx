"use client";

import { FACE_SWAP_CREDITS } from "@/lib/face-swap/credits";
import { useEffect, useRef, useState } from "react";
import { Download, ImagePlus, Loader2, ScanFace, X, Maximize2 } from "lucide-react";
import type { SelectedToolProps } from "@/types/selected-tool";
import { optimizeGenerationImage, MAX_GENERATION_IMAGE_BYTES } from "@/lib/image-upload-client";
import { uploadUpscaylImage as uploadInputImage } from "@/lib/upscayl-upload-client";
import { moderatedGenerationFetch } from "@/lib/moderated-generation-fetch";
import { faceSwapCopy } from "@/lib/face-swap/copy";
import {useImageReload} from "@/lib/use-image-reload";
import {Dialog,DialogContent,DialogTitle,DialogDescription} from "@/components/ui/dialog";
import downloadPhoto from "@/utils/downloadPhoto";

// Use the editor's recovery hook without introducing a second i18n context
// inside the independently loaded tool module.
function ResultImage({src,alt,className,retryLabel}: {src:string;alt:string;className:string;retryLabel?:string}) {
  const state=useImageReload(src);
  return <><img key={state.key} src={src} alt={alt} className={className} onError={state.error} onLoad={state.loaded}/>
    {state.failed&&retryLabel&&<button type="button" className={actionClass} onClick={state.retry}><span>{retryLabel}</span></button>}</>;
}
type ImageSlot = {file: File; preview: string};
type Job = {
  clientId: string; id?: string; images: string[]; created: number;
  status: "submitting" | "unknown" | "processing" | "moderating" | "completed" | "failed";
  url?: string; error?: string; refund?: string; batchId?: string; batchIndex?: number; storagePending?: boolean; pollError?: boolean;
};
const unresolved = (j: Job) => ["submitting", "unknown", "processing", "moderating"].includes(j.status) || (j.status === "completed" && !j.url);
const needsPoll = (j: Job) => j.storagePending || (j.status === "completed" && !j.url) || unresolved(j) || (j.status === "failed" && ["pending", "failed"].includes(j.refund || ""));
const storageKey = (owner: string) => `affinitystudio:face-swap:v1:${owner}`;
const actionClass = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-white/15 px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50";

export default function FaceSwapGenerator({ locale, user, setUser, setShowSignModal, setShowPricingModal }: SelectedToolProps) {
  const copy = faceSwapCopy(locale);
  const owner = user?.uuid || "";
  const ownerRef = useRef(owner); ownerRef.current = owner;
  const userRef = useRef(user); userRef.current = user;
  const [images, setImages] = useState<(ImageSlot | null)[]>([null, null]);
  const imageRef = useRef(images); imageRef.current = images;
  const [count, setCount] = useState(1);
  const [jobs, setJobs] = useState<Job[]>([]);
  const jobsRef = useRef<Job[]>([]);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [preparing, setPreparing] = useState(false);
  const [message, setMessage] = useState("");
  const [downloading, setDownloading] = useState<string | null>(null);
  const downloadLock=useRef(false);
  const [preview,setPreview]=useState<Job|null>(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => {
    mounted.current = false;
    imageRef.current.forEach(image => { if (image) URL.revokeObjectURL(image.preview); });
  }; }, []);

  function save(next: Job[], scope = owner) {
    if (ownerRef.current !== scope) return;
    jobsRef.current = next;
    if (mounted.current) setJobs(next);
    try { sessionStorage.setItem(storageKey(scope), JSON.stringify(next)); } catch {}
  }
  function update(clientId: string, patch: Partial<Job>, scope: string) {
    save(jobsRef.current.map(j => j.clientId === clientId ? {...j, ...patch} : j), scope);
  }
  useEffect(() => {
    jobsRef.current = []; setJobs([]); setMessage(""); setPreview(null);
    if (!owner) return;
    try {
      const cached: unknown = JSON.parse(sessionStorage.getItem(storageKey(owner)) || "[]");
      if (!Array.isArray(cached)) return;
      const valid = cached.filter(j => typeof j?.clientId === "string" && Array.isArray(j.images) && j.images.length === 2 &&
        j.images.every((url: unknown) => typeof url === "string" && url.startsWith("https://")) && Date.now() - j.created < 86400000)
        .slice(0, 4).map(j => ({...j, status: j.status === "submitting" ? "unknown" : j.status} as Job));
      jobsRef.current = valid; setJobs(valid);
    } catch {}
  }, [owner]);

  async function refreshCredits(scope: string) {
    try {
      const response = await fetch("/api/get-user-credits", {method: "POST",signal:AbortSignal.timeout(15000)});
      const result = await response.json();
      if (ownerRef.current === scope && userRef.current?.uuid === scope && result.code === 0 && result.data)
        setUser({...userRef.current, credits: result.data});
    } catch {}
  }
  const errorCopy = (code?: string) => code === "face_swap_not_configured" ? copy.notConfigured : code === "insufficient_credits" ? copy.creditError : copy.rejected;
  async function poll(job: Job, scope: string) {
    try {
      const query = new URLSearchParams(job.id ? {generation_id: job.id} : {client_request_id: job.clientId});
      const response = await fetch(`/api/face-swap/status?${query}`, {cache: "no-store", signal: AbortSignal.timeout(30000)});
      const result = await response.json();
      if (response.ok && result.success && result.data) {
        const d = result.data;
        if (!["processing", "moderating", "completed", "failed"].includes(d.status)) return;
        update(job.clientId, {id: d.uuid || job.id, status: d.status, url: d.generated_image_url, refund: d.refund_status, error: d.error_code,storagePending:!!d.storage_pending,pollError:false}, scope);
        if ((d.status !== job.status && (d.status === "completed" || d.status === "failed")) || (d.refund_status === "succeeded" && job.refund !== "succeeded")) void refreshCredits(scope);
      } else if ([400, 402, 409, 422].includes(response.status) || result.error === "face_swap_not_configured") {
        update(job.clientId, {status: "failed", error: result.error}, scope);
      }
      else update(job.clientId,{pollError:true},scope);
    } catch { update(job.clientId,{pollError:true},scope); }
  }
  useEffect(() => {
    if (!owner || !jobs.some(needsPoll)) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      if (!active) return;
      await Promise.all(jobsRef.current.filter(needsPoll).map(j => poll(j, owner)));
      if (active) timer = setTimeout(tick, 5000);
    };
    timer = setTimeout(tick, 1500);
    return () => { active = false; clearTimeout(timer); };
    // A single loop reads the current jobs; it never submits provider work.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [owner, jobs.some(needsPoll)]);

  async function choose(index: number, file?: File) {
    if (!file || preparing || lock.current) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || !file.size || file.size > MAX_GENERATION_IMAGE_BYTES) {
      setMessage(copy.uploadError); return;
    }
    setPreparing(true); setMessage("");
    try {
      const optimized = await optimizeGenerationImage(file, {maxEdge: 2048, webpQuality: 0.9, processSmallFiles: true});
      const next = [...imageRef.current];
      if (next[index]) URL.revokeObjectURL(next[index]!.preview);
      next[index] = {file: optimized, preview: URL.createObjectURL(optimized)};
      imageRef.current = next; setImages(next);
    } catch { setMessage(copy.uploadError); }
    finally { setPreparing(false); }
  }
  async function submit(job: Job, scope: string) {
    update(job.clientId, {status: "submitting", error: undefined}, scope);
    try {
      const response = await moderatedGenerationFetch("/api/face-swap/generate", {method: "POST",
        headers: {"Content-Type": "application/json", "x-generation-request-id": job.clientId},
        body: JSON.stringify({client_request_id: job.clientId, model: "face-swap", mode: "edit", prompt: "Image face swap", imageUrls: job.images,...(job.batchId?{batch_id:job.batchId,batch_index:job.batchIndex}:{})})});
      const result = await response.json();
      if (response.ok && result.success && result.generation_id) {
        // Query terminal state too, so refunds and persisted output URLs are authoritative.
        update(job.clientId, {id: result.generation_id, status: "processing"}, scope);
        void refreshCredits(scope);
      } else if ((response.status < 500 && response.status !== 202) || result.error === "face_swap_not_configured") {
        update(job.clientId, {status: "failed", error: result.error}, scope);
      } else update(job.clientId, {status: "unknown"}, scope);
    } catch { update(job.clientId, {status: "unknown"}, scope); }
  }
  async function generate() {
    if (lock.current || preparing || jobsRef.current.some(unresolved)) return;
    if (!owner) { setShowSignModal(true); return; }
    if (!images[0] || !images[1]) return;
    if (typeof user?.credits?.left_credits === "number" && user.credits.left_credits < count * FACE_SWAP_CREDITS) {
      setMessage(copy.creditError); setShowPricingModal(true); return;
    }
    lock.current = true; setBusy(true); setMessage(""); save([]);
    try {
      const urls = await Promise.all(images.map(image => uploadInputImage(image!.file, owner)));
      if (!mounted.current || ownerRef.current !== owner) return;
      let batchId:string|undefined;
      if(count>1){
        const response=await fetch("/api/generate-batch",{method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({prompt:"Image face swap",mode:"edit",model:"face-swap",output_count:count}),signal:AbortSignal.timeout(30000)});
        const result=await response.json();
        if(!response.ok||!result.success||!result.batch_id){setMessage(errorCopy(result.error));if(result.error==="insufficient_credits")setShowPricingModal(true);return;}
        batchId=result.batch_id;
      }
      if(!mounted.current||ownerRef.current!==owner)return;
      const next: Job[] = Array.from({length: count}, (_,index) => ({clientId: crypto.randomUUID(), images: urls, created: Date.now(), status: "submitting",batchId,batchIndex:batchId?index+1:undefined}));
      save(next);
      await Promise.all(next.map(job => submit(job, owner)));
    } catch { setMessage(copy.uploadFailed); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  }
  async function resume(job: Job) {
    if (lock.current || !owner) return;
    lock.current = true; setBusy(true);
    try {
      await poll(job, owner);
      const latest = jobsRef.current.find(j => j.clientId === job.clientId);
      // Only explicit resume may resend a lost request, with the SAME immutable ID and input.
      if (latest?.status === "unknown") await submit(latest, owner);
    } finally { lock.current = false; if (mounted.current) setBusy(false); }
  }
  async function downloadMany(items:Job[],id:string) {
    if(downloadLock.current)return;downloadLock.current=true;
    setDownloading(id); setMessage("");
    try {
      for(const job of items){if(!job.url)continue;
      const extension = new URL(job.url, window.location.origin).pathname.match(/\.(png|jpe?g|webp)$/i)?.[1] || "png";
      await downloadPhoto(job.url, `face-swap-${job.id || job.clientId}.${extension}`);}
    }
    catch { setMessage(copy.downloadError); }
    finally {downloadLock.current=false;if(mounted.current)setDownloading(null);}
  }
  const download=(job:Job)=>downloadMany([job],job.clientId);
  const displayed:Job[]=jobs.length?jobs:busy?Array.from({length:count},(_,i)=>({clientId:`upload-${i}`,images:[],created:0,status:"submitting"})):[];
  const completed=jobs.filter(j=>j.status==="completed"&&j.url);
  const disabled = busy || preparing || jobs.some(unresolved);
  return <div data-face-swap className="mx-auto grid w-full max-w-[1680px] gap-5 rounded-2xl border border-white/10 bg-slate-950/70 p-4 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
    <div className="min-w-0 space-y-5">
      <div><h2 className="flex items-center gap-2 text-2xl font-bold"><ScanFace aria-hidden="true"/><span>{copy.title}</span></h2>
        <p className="mt-2 text-sm text-slate-400"><span>{copy.subtitle}</span></p></div>
      <div className="grid min-w-0 grid-cols-2 gap-3">
        {[copy.target, copy.donor].map((label, index) => <div key={index} className="min-w-0 space-y-2">
          <label className="block text-sm font-semibold" htmlFor={`face-swap-input-${index}`}><span>{label}</span></label>
          <div data-face-swap-upload className="relative flex h-28 items-center justify-center overflow-hidden rounded-xl border border-dashed border-white/20 bg-white/[0.03] sm:h-36">
            <label htmlFor={`face-swap-input-${index}`} className="flex h-full w-full cursor-pointer items-center justify-center focus-within:ring-2 focus-within:ring-emerald-400">
            {images[index] ? <img src={images[index]!.preview} alt={label} className="h-full w-full object-contain"/> : <ImagePlus className="size-7 text-slate-500" aria-hidden="true"/>}
            </label>
            {images[index] && <button type="button" disabled={disabled} aria-label={`${copy.remove} ${label}`} className="absolute right-2 top-2 rounded-lg bg-black/75 p-2 disabled:opacity-50" onClick={() => {
              const next = [...imageRef.current]; if (next[index]) URL.revokeObjectURL(next[index]!.preview); next[index] = null; imageRef.current = next; setImages(next);
            }}><X className="size-5"/></button>}
          </div>
          <input id={`face-swap-input-${index}`} aria-label={label} type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled}
            className="peer sr-only"
            onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; void choose(index, file); }}/>
          <label htmlFor={`face-swap-input-${index}`} className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-white/15 px-2 py-2 text-center text-xs font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-emerald-400 ${disabled ? "pointer-events-none opacity-50" : "hover:bg-white/10"}`}><span>{images[index] ? copy.replace : copy.choose}</span></label>
          <p className="text-xs text-slate-400"><span>{index === 0 ? copy.targetHint : copy.donorHint}</span></p>
        </div>)}
      </div>
      <p className="text-xs text-slate-500"><span>{copy.formats}</span></p>
      <fieldset disabled={disabled} className="min-w-0 space-y-3">
        <legend className="text-sm font-semibold"><span>{copy.quantity}</span></legend>
        <div className="grid grid-cols-4 gap-2">
          {[1, 2, 3, 4].map(n => <label key={n} className={`flex min-h-11 min-w-0 cursor-pointer items-center justify-center gap-2 rounded-xl border px-2 py-2 text-sm font-semibold ${count === n ? "border-emerald-400 bg-emerald-400/15 text-emerald-300" : "border-white/15 bg-white/[0.03]"} ${disabled ? "cursor-not-allowed opacity-50" : "hover:border-emerald-400/60"}`}>
            <input type="radio" name="face-swap-count" value={n} checked={count === n} onChange={() => setCount(n)} className="size-4 shrink-0 accent-emerald-400"/>
            <span>{n}</span>
          </label>)}
        </div>
      </fieldset>
      <p className="text-sm text-slate-400"><span>{copy.cost.replace("{credits}", String(count * FACE_SWAP_CREDITS)).replace("{perImage}", String(FACE_SWAP_CREDITS))}</span></p>
      {message && <p role="alert" className="text-sm text-amber-300"><span>{message}</span></p>}
      <button type="button" disabled={disabled || !images[0] || !images[1]} onClick={() => void generate()} className={`${actionClass} w-full border-emerald-300/50 bg-emerald-400 text-emerald-950`}>
        {disabled ? <Loader2 className="size-4 animate-spin" aria-hidden="true"/> : <ScanFace className="size-4" aria-hidden="true"/>}<span>{disabled ? copy.generating : copy.generate}</span>
      </button>
    </div>
    <div className="min-w-0 rounded-xl border border-white/10 bg-black/20 p-3 sm:p-4" aria-label={copy.results}>
      {displayed.length>0&&<div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold"><span>{copy.results}</span></h3>
        <span role="status" className="text-xs text-slate-400"><span>{`${completed.length} / ${displayed.length}`}</span></span>
        {completed.length>1&&<button type="button" disabled={downloading!==null} className={actionClass} onClick={()=>void downloadMany(completed,"all")}>
          {downloading==="all"?<Loader2 className="size-4 animate-spin"/>:<Download className="size-4"/>}<span>{copy.downloadAll}</span></button>}
      </div>}
      {!displayed.length ? <div className="flex min-h-64 items-center justify-center p-6 text-center text-sm text-slate-500"><span>{copy.empty}</span></div> :
        <div className={`grid gap-3 ${displayed.length > 1 ? "min-[540px]:grid-cols-2" : ""}`}>
          {displayed.map((job, index) => <div key={job.clientId} className="min-w-0 space-y-3 rounded-xl border border-white/10 p-3">
            <div className="relative flex aspect-square items-center justify-center overflow-hidden rounded-lg bg-white/[0.025]">
              {job.status === "completed" && job.url ? <button type="button" className="h-full w-full" aria-label={`${copy.preview} ${index+1}`} onClick={()=>setPreview(job)}><ResultImage src={job.url} alt={`${copy.title} ${index + 1}`} className="h-full w-full object-contain"/><span className="absolute right-2 top-2 rounded-lg bg-black/70 p-2"><Maximize2 className="size-4"/></span></button> :
                <div className="space-y-2 p-4 text-center text-sm text-slate-400" aria-live="polite">
                  {unresolved(job) && <Loader2 className="mx-auto size-6 animate-spin" aria-hidden="true"/>}
                  <p><span>{job.status === "failed" ? job.id ? copy.failed : errorCopy(job.error) : job.status === "unknown" ? copy.unknown : copy.processing}</span></p>
                  {job.refund && job.refund !== "none" && <p><span>{job.refund === "succeeded" ? copy.refunded : copy.refundPending}</span></p>}
                </div>}
            </div>
            {(job.status === "unknown" || job.pollError) && <button type="button" disabled={busy} className={`${actionClass} w-full`} onClick={() => void resume(job)}><span>{copy.resume}</span></button>}
            {job.status === "completed" && job.url && <button type="button" disabled={downloading !== null} className={`${actionClass} w-full`} onClick={() => void download(job)}>
              {downloading===job.clientId?<Loader2 className="size-4 animate-spin"/>:<Download className="size-4" aria-hidden="true"/>}<span>{copy.download}</span></button>}
          </div>)}
        </div>}
    </div>
    <Dialog open={!!preview} onOpenChange={open=>{if(!open)setPreview(null);}}>
      <DialogContent className="max-h-[92dvh] w-[calc(100%-2rem)] max-w-4xl overflow-y-auto p-4" onOpenAutoFocus={event=>event.preventDefault()}>
        <DialogTitle><span>{copy.title}</span></DialogTitle><DialogDescription><span>{copy.preview}</span></DialogDescription>
        {preview?.url&&<><ResultImage retryLabel={copy.resume} src={preview.url} alt={copy.title} className="max-h-[68dvh] w-full object-contain"/><button type="button" className={actionClass} disabled={downloading!==null} onClick={()=>void download(preview)}><Download className="size-4"/><span>{copy.download}</span></button></>}
      </DialogContent>
    </Dialog>
  </div>;
}
