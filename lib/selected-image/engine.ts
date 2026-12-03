import type { ImageGeneration } from "../../types/image-generation";
import { SELECTED_IMAGE_RUNTIME, isSelectedImageModel, selectedImagePlan } from "./catalog";
import type { ImageInput, SubmissionResult, Target, TaskResult } from "./providers";
export type Job = ImageGeneration;
export type Patch = Partial<Job>;
export interface EngineDependencies {
  now(): number;
  taskId(): string;
  get(id: string): Promise<Job | undefined>;
  cas(record: Job, patch: Patch): Promise<Job | undefined>;
  submit(target: Target, input: ImageInput, taskId: string, record: Job): Promise<SubmissionResult>;
  query(target: Target, taskId: string): Promise<TaskResult>;
  deliver(record: Job, url: string): Promise<Job>;
  fail(record: Job, code: string): Promise<Job>;
}
export function isSelectedImageJob(record: Job) {
  return record.request_params?.runtime === SELECTED_IMAGE_RUNTIME && isSelectedImageModel(record.request_params.requestedModel);
}
function inputFor(record: Job): ImageInput {
  const p = record.request_params;
  if (!p || !isSelectedImageModel(p.requestedModel) || !["t2i","edit"].includes(p.mode)) throw Error("invalid_selected_image_job");
  return { model:p.requestedModel, mode:p.mode as ImageInput["mode"], prompt:p.prompt, aspectRatio:p.aspectRatio, images:p.publicImageUrls };
}
export function targetFor(record: Job) {
  const input = inputFor(record);
  const target = selectedImagePlan(input.model,input.mode)[(record.active_attempt_no || 1)-1];
  if (!target || target.provider !== record.actual_provider || target.model !== record.actual_model) throw Error("selected_image_target_mismatch");
  return target;
}
const LEASE = 120000;
const DEADLINE = 20 * 60000;
export function createSelectedImageEngine(d: EngineDependencies) {
  const latest = async (r:Job) => await d.get(r.uuid) || r;
  const timestamp = (delta=0) => new Date(d.now()+delta).toISOString();
  async function failed(r:Job, code:string, retryable:boolean): Promise<Job> {
    if (!retryable || (r.active_attempt_no || 1) >= 3) return d.fail(r,code);
    const p=inputFor(r);
    const next=(r.active_attempt_no || 1)+1;
    const target=selectedImagePlan(p.model,p.mode)[next-1];
    const claimed=await d.cas(r,{
      active_attempt_no:next, actual_provider:target.provider, actual_model:target.model,
      active_external_task_id:null as any, active_attempt_started_at:timestamp(),
      provider_last_state:"ready", provider_next_poll_at:null as any,
      provider_error_code:code, fallback_status:next===3 ? "starting" : "none",
    });
    return claimed ? start(claimed) : latest(r);
  }
  async function consume(r:Job, result:TaskResult): Promise<Job> {
    if(result.state==="failed") return failed(r,result.code,result.retryable);
    if(result.state==="processing") {
      await d.cas(r,{provider_last_state:"processing",provider_next_poll_at:timestamp(3000)});
      return latest(r);
    }
    const claimed=await d.cas(r,{provider_last_state:"delivering",provider_next_poll_at:timestamp(LEASE)});
    if(!claimed) return latest(r);
    try { return await d.deliver(claimed,result.url); }
    catch {
      // Retain the paid task: retry delivery/query, never regenerate on an R2 failure.
      await d.cas(claimed,{provider_last_state:"processing",provider_next_poll_at:timestamp(10000),provider_error_code:"result_delivery_pending"});
      return latest(r);
    }
  }
  async function start(r:Job): Promise<Job> {
    if(!isSelectedImageJob(r) || r.status!=="processing" || r.provider_last_state!=="ready") return latest(r);
    const target=targetFor(r);
    const taskId=d.taskId();
    const claimed=await d.cas(r,{
      provider_last_state:"submitting",provider_next_poll_at:timestamp(LEASE),
      // Persist Runware's client-generated identity BEFORE dispatch, including unknown outcomes.
      active_external_task_id:target.provider==="runware" ? taskId : null as any,
    });
    if(!claimed) return latest(r);
    let result: SubmissionResult;
    try { result=await d.submit(target,inputFor(claimed),taskId,claimed); }
    catch { result={outcome:"unknown"}; }
    if(result.outcome==="rejected") return failed(claimed,result.code,result.retryable);
    if(result.outcome==="unknown") {
      await d.cas(claimed,{provider_last_state:"unknown",provider_next_poll_at:timestamp(10000)});
      return latest(r);
    }
    const active=await d.cas(claimed,{
      active_external_task_id:result.taskId,provider_last_state:"processing",provider_next_poll_at:timestamp(3000),
      fallback_status:(claimed.active_attempt_no || 1)===3 ? "processing" : "none",
    });
    return active && result.result ? consume(active,result.result) : latest(r);
  }
  async function sync(r:Job):Promise<Job> {
    if(!isSelectedImageJob(r) || r.status!=="processing") return r;
    if(r.provider_last_state==="ready") return start(r);
    if(Date.parse(r.provider_next_poll_at || "")>d.now()) return r;
    const expired=d.now()-Date.parse(r.created_at)>DEADLINE;
    if(!r.active_external_task_id) {
      if(expired) return d.fail(r,"generation_timeout");
      await d.cas(r,{provider_next_poll_at:timestamp(10000)});
      return latest(r);
    }
    const claimed=await d.cas(r,{provider_last_state:"querying",provider_next_poll_at:timestamp(LEASE)});
    if(!claimed) return latest(r);
    try {
      const result=await d.query(targetFor(claimed),claimed.active_external_task_id!);
      if(expired && result.state==="processing") return d.fail(claimed,"generation_timeout");
      return consume(claimed,result);
    } catch {
      if(expired) return d.fail(claimed,"generation_timeout");
      await d.cas(claimed,{provider_last_state:"processing",provider_next_poll_at:timestamp(10000),provider_error_code:"provider_query_pending"});
      return latest(r);
    }
  }
  async function webhook(r:Job, attempt:number, provider:string, taskId:string):Promise<Job> {
    if(!isSelectedImageJob(r) || r.status!=="processing" || r.active_attempt_no!==attempt || r.actual_provider!==provider) return r;
    if(r.active_external_task_id && r.active_external_task_id!==taskId) return r;
    // Callback bodies are wake-up hints. Authenticated provider polling verifies task/model/output.
    if(["querying","delivering"].includes(r.provider_last_state || "") && Date.parse(r.provider_next_poll_at || "")>d.now()) return r;
    const claimed=await d.cas(r,{active_external_task_id:taskId,provider_last_state:"processing",provider_next_poll_at:null as any});
    return claimed ? sync(claimed) : latest(r);
  }
  return {start,sync,webhook};
}
