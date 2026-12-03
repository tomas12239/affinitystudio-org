import { WAVESPEED_MODEL, REPLICATE_MODEL, REPLICATE_VERSION, type FaceSwapProvider } from "./catalog.ts";
export type Target = { provider: FaceSwapProvider; model: string };
/** Original/target image first, face donor second, for BOTH adapters. */
export type ImageInput = { images: [string, string] };
export type TaskResult = { state: "processing" } | { state: "succeeded"; url: string } | { state: "failed"; code: string; retryable: boolean };
export type SubmissionResult = { outcome: "unknown" } | { outcome: "rejected"; code: string; retryable: boolean } | { outcome: "accepted"; taskId: string; result?: TaskResult };
const origins = { wavespeed: "https://api.wavespeed.ai/api/v3", replicate: "https://api.replicate.com/v1" };
const key = (provider: FaceSwapProvider) => (provider === "wavespeed" ? process.env.WAVESPEED_API_KEY : process.env.REPLICATE_API_TOKEN)?.trim();
export const faceSwapConfigured = () => Boolean(key("wavespeed") && key("replicate"));
function assertTarget(target: Target) {
  if (target.model !== (target.provider === "wavespeed" ? WAVESPEED_MODEL : REPLICATE_MODEL)) throw Error("face_swap_model_mismatch");
}
export function providerBody(target: Target, input: ImageInput, callback: string) {
  assertTarget(target);
  return target.provider === "wavespeed" ? {
    image: input.images[0], face_image: input.images[1], target_index: 0, target_gender: "all",
    output_format: "png", enable_base64_output: false, enable_sync_mode: false,
  } : {
    version: REPLICATE_VERSION, input: { input_image: input.images[0], swap_image: input.images[1] },
    webhook: callback, webhook_events_filter: ["completed"],
  };
}
const validId = (id: unknown): id is string => typeof id === "string" && /^[a-zA-Z0-9_-]{1,200}$/.test(id);
export function callbackTaskId(provider: FaceSwapProvider, payload: any) {
  const data = provider === "wavespeed" ? payload?.data || payload : payload;
  return validId(data?.id) ? data.id as string : undefined;
}
function failure(message: unknown): TaskResult & {state: "failed"} {
  const detail = typeof message === "object" && message ? JSON.stringify(message) : String(message || "");
  const policy = /nsfw|safety|moderation|policy|sensitive|prohibited/i.test(detail);
  const invalid = /no face|face.*not (found|detect)|invalid.*(image|input)|face detection/i.test(detail);
  return {state: "failed", code: policy ? "provider_policy_blocked" : invalid ? "face_not_detected" : "provider_failed", retryable: !policy && !invalid};
}
export function parseTask(target: Target, taskId: string, payload: any): TaskResult {
  assertTarget(target);
  const data = target.provider === "wavespeed" ? payload?.data || payload : payload;
  if (!data || data.id !== taskId || (data.model && data.model !== target.model) ||
    (target.provider === "replicate" && data.version && data.version !== REPLICATE_VERSION)) throw Error("face_swap_task_mismatch");
  const status = data.status;
  if (["failed", "canceled", "cancelled", "timeout", "deleted"].includes(status)) return failure(data.error || data.message);
  if (status !== (target.provider === "wavespeed" ? "completed" : "succeeded")) {
    if (!["created", "starting", "in_queue", "in_progress", "processing", "queued", "running", "pending"].includes(status)) throw Error("face_swap_unknown_status");
    return {state: "processing"};
  }
  const url = target.provider === "wavespeed" ? data.outputs?.[0] : data.output;
  if (typeof url !== "string") throw Error("face_swap_output_missing");
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) throw Error("face_swap_output_invalid");
  return {state: "succeeded", url};
}
export async function submitProvider(target: Target, input: ImageInput, _requestId: string, callback: string): Promise<SubmissionResult> {
  const token = key(target.provider);
  if (!token) return {outcome: "rejected", code: "provider_not_configured", retryable: true};
  const url = new URL(`${origins[target.provider]}/${target.provider === "wavespeed" ? WAVESPEED_MODEL : "predictions"}`);
  if (target.provider === "wavespeed") url.searchParams.set("standard_webhook", callback);
  let response: Response;
  try {
    response = await fetch(url, {method: "POST", redirect: "manual", signal: AbortSignal.timeout(25000),
      headers: {Authorization: `Bearer ${token}`, "Content-Type": "application/json"}, body: JSON.stringify(providerBody(target, input, callback))});
  } catch { return {outcome: "unknown"}; }
  const payload = await response.json().catch(() => null);
  // Gateways may fail AFTER accepting a paid job. Never resubmit those blindly.
  if (response.status >= 500 || [408, 409].includes(response.status)) return {outcome: "unknown"};
  if (!response.ok) {
    if (![400, 401, 402, 403, 404, 422, 429].includes(response.status)) return {outcome: "unknown"};
    const reason = failure(payload?.error || payload?.message);
    return {outcome: "rejected", code: reason.code, retryable: reason.retryable && [401, 402, 404, 429].includes(response.status)};
  }
  const id = callbackTaskId(target.provider, payload);
  if (!id) return {outcome: "unknown"};
  // Save the accepted ID even if an optional immediate result is malformed.
  return {outcome: "accepted", taskId: id};
}
export async function queryProvider(target: Target, taskId: string): Promise<TaskResult> {
  assertTarget(target);
  if (!validId(taskId) || !key(target.provider)) throw Error("face_swap_query_configuration");
  const suffix = target.provider === "wavespeed" ? "/result" : "";
  const response = await fetch(`${origins[target.provider]}/predictions/${encodeURIComponent(taskId)}${suffix}`, {
    redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(15000), headers: {Authorization: `Bearer ${key(target.provider)}`},
  });
  if (!response.ok) throw Error("face_swap_query_pending");
  return parseTask(target, taskId, await response.json());
}
