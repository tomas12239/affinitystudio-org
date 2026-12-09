import { IMAGE_DIMENSIONS, selectedImagePlan, type SelectedImageModel, type SelectedImageMode } from "./catalog";
export type ImageInput = { model: SelectedImageModel; mode: SelectedImageMode; prompt: string; aspectRatio: string; images: string[] };
export type Target = ReturnType<typeof selectedImagePlan>[number];
export type TaskResult =
  | { state: "processing" }
  | { state: "succeeded"; url: string }
  | { state: "failed"; code: string; retryable: boolean };
export type SubmissionResult =
  | { outcome: "accepted"; taskId: string; result?: TaskResult }
  | { outcome: "unknown" }
  | { outcome: "rejected"; code: string; retryable: boolean };
const runwareUrl = () => (process.env.RUNWARE_BASE_URL || "https://api.runware.ai/v1").replace(/\/$/, "");
const kieUrl = "https://kieai.erweima.ai/api/v1/jobs";
const key = (target: Target) => process.env[target.provider === "runware" ? "RUNWARE_API_KEY" : "KIE_API_KEY"]?.trim();
const headers = (target: Target) => ({ Authorization: `Bearer ${key(target)}`, "Content-Type": "application/json" });
const isPolicy = (code: string) => /policy|moderation|nsfw|safety|prohibited|content.?filter|sensitive/i.test(code);
export const canRetryFailure = (code: string) => !isPolicy(code) && !/invalid|unsupported|format|parameter|image.?size|bad.?request/i.test(code);
const imageSize = (ratio: string) => ({ "1:1":"square_hd", "16:9":"landscape_16_9", "9:16":"portrait_16_9", "4:3":"landscape_4_3", "3:4":"portrait_4_3" }[ratio] || (Number(ratio.split(":")[0]) > Number(ratio.split(":")[1]) ? "landscape_4_3" : "portrait_4_3"));
export function providerBody(target: Target, input: ImageInput, taskId: string, callback: string) {
  const [width,height] = IMAGE_DIMENSIONS[input.aspectRatio];
  if (target.provider === "runware") return [{
    taskType: "imageInference", taskUUID: taskId, model: target.model,
    positivePrompt: input.prompt, width, height, numberResults: 1,
    outputType: "URL", outputFormat: "PNG", deliveryMethod: "async", includeCost: true,
    webhookURL: callback,
    ...(input.model === "qwen-image" ? { steps: input.mode === "edit" ? 8 : 20 } : {}),
    ...(input.mode === "edit" ? { inputs: { referenceImages: input.images } } : {}),
  }];
  return { model: target.model, callBackUrl: callback, input: input.model === "qwen-image" ? {
    prompt: input.prompt, image_size: imageSize(input.aspectRatio), num_inference_steps: 20,
    guidance_scale: 4, output_format: "png", enable_safety_checker: true,
    ...(input.mode === "edit" ? { image_url: input.images[0] } : {}),
  } : {
    prompt: input.prompt, aspect_ratio: input.aspectRatio, size: "1K", output_format: "png", nsfw_checker: true,
    ...(input.mode === "edit" ? { image_urls: input.images } : {}),
  }};
}
const items = (value: any): any[] => Array.isArray(value) ? value : value ? [value] : [];
export function callbackTaskId(provider: Target["provider"], payload: any): string | undefined {
  const id = provider === "runware"
    ? [...items(payload?.data), ...items(payload?.errors), payload].find(x => typeof x?.taskUUID === "string")?.taskUUID
    : payload?.data?.taskId;
  return typeof id === "string" && id.length <= 200 ? id : undefined;
}
export function parseTask(target: Target, taskId: string, payload: any): TaskResult {
  const data = target.provider === "runware"
    ? [...items(payload?.errors), ...items(payload?.data), payload].find(x => x?.taskUUID === taskId)
    : payload?.data;
  if (!data || (target.provider === "kie" && data.taskId !== taskId)) throw Error("provider_task_identity_mismatch");
  if (data.model && data.model !== target.model) throw Error("provider_model_identity_mismatch");
  const state = String(data.state || data.status || "").toLowerCase();
  if (["fail","failed","error"].includes(state) || data.error || (target.provider === "runware" && items(payload?.errors).includes(data))) {
    const code = String(data.failCode || data.error?.code || data.code || "provider_failed");
    const message = String(data.failMsg || data.error?.message || data.message || "");
    return { state: "failed", code: isPolicy(code + message) ? "provider_policy_blocked" : code, retryable: canRetryFailure(code + message) };
  }
  let url = data.imageURL;
  if (target.provider === "kie" && state === "success") {
    let result;
    try { result = typeof data.resultJson === "string" ? JSON.parse(data.resultJson) : data.resultJson; } catch { throw Error("invalid_provider_result"); }
    url = result?.resultUrls?.[0];
  }
  if (url || state === "success" || state === "succeeded") {
    if (typeof url !== "string" || !url.startsWith("https://")) throw Error("missing_provider_result_url");
    return { state: "succeeded", url };
  }
  return { state: "processing" };
}
export async function submitProvider(target: Target, input: ImageInput, taskId: string, callback: string): Promise<SubmissionResult> {
  if (!key(target)) return { outcome: "rejected", code: "provider_key_missing", retryable: true };
  let response: Response;
  let payload: any;
  try {
    response = await fetch(target.provider === "runware" ? runwareUrl() : `${kieUrl}/createTask`, {
      method:"POST", headers: headers(target), body:JSON.stringify(providerBody(target,input,taskId,callback)), signal:AbortSignal.timeout(25000),
    });
    payload = await response.json();
  } catch { return { outcome:"unknown" }; }
  // A 5xx / timeout may follow successful creation. Do not create another paid task.
  if (response.status >= 500 || response.status === 408) return { outcome:"unknown" };
  if (!response.ok || (target.provider === "kie" && Number(payload.code) !== 200)) {
    const code = String(payload.code || response.status);
    if (Number(code) >= 500) return { outcome:"unknown" };
    return { outcome:"rejected", code:`provider_${code}`, retryable: !isPolicy(String(payload.msg || "")) && [401,402,403,429].includes(Number(code)) };
  }
  if (target.provider === "kie") {
    const id = callbackTaskId("kie", payload);
    return id ? { outcome:"accepted", taskId:id } : { outcome:"unknown" };
  }
  const failure = items(payload.errors).find(x => !x.taskUUID || x.taskUUID === taskId);
  if (failure) {
    const code = String(failure.code || "runware_failed");
    return { outcome:"rejected", code, retryable:canRetryFailure(code + String(failure.message || "")) };
  }
  if (callbackTaskId("runware",payload) !== taskId) return { outcome:"unknown" };
  return { outcome:"accepted", taskId, result:parseTask(target,taskId,payload) };
}
export async function queryProvider(target: Target, taskId: string): Promise<TaskResult> {
  if (!key(target)) throw Error("provider_key_missing");
  const response = await fetch(target.provider === "runware" ? runwareUrl() : `${kieUrl}/recordInfo?taskId=${encodeURIComponent(taskId)}`, {
    method:target.provider === "runware" ? "POST" : "GET", headers:headers(target), signal:AbortSignal.timeout(15000), cache:"no-store",
    ...(target.provider === "runware" ? { body:JSON.stringify([{ taskType:"getResponse", taskUUID:taskId }]) } : {}),
  });
  const payload = await response.json();
  if (!response.ok || (target.provider === "kie" && Number(payload.code) !== 200)) throw Error("provider_query_failed");
  return parseTask(target,taskId,payload);
}
