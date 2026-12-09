import { buildSeedanceMediaInput } from "@/lib/video-model-config";

export type KieVideoApiFamily = "kie_veo31" | "kie_jobs_seedance";

export const KIE_SEEDANCE_1_5_PRO_MODEL = "bytedance/seedance-1.5-pro";
export const KIE_SEEDANCE_2_MODEL = "bytedance/seedance-2";
export const KIE_SEEDANCE_2_FAST_MODEL = "bytedance/seedance-2-fast";
const VEO_MODELS = new Set(["veo3_lite", "veo3_fast", "veo3"]);
const SEEDANCE_MODELS = new Set([
  KIE_SEEDANCE_1_5_PRO_MODEL,
  KIE_SEEDANCE_2_MODEL,
  KIE_SEEDANCE_2_FAST_MODEL,
]);

export function isKieVeoModel(model?: string) { return Boolean(model && VEO_MODELS.has(model)); }
export function isKieSeedanceModel(model?: string) { return Boolean(model && SEEDANCE_MODELS.has(model)); }
export function resolveKieVideoModel(value?: string) {
  if (value && (VEO_MODELS.has(value) || SEEDANCE_MODELS.has(value))) return value;
  return "veo3_lite";
}
export function resolveKieVideoApiFamily(model?: string): KieVideoApiFamily {
  return isKieSeedanceModel(resolveKieVideoModel(model)) ? "kie_jobs_seedance" : "kie_veo31";
}
export function mapSecondsToSeedanceDuration(seconds: unknown) {
  const parsed = Math.floor(Number(String(seconds || 8).replace(/s$/i, "")) || 8);
  return Math.max(4, Math.min(15, parsed));
}
export function normalizeVeoDuration(value: unknown) {
  const seconds = Math.round(Number(String(value || 8).replace(/s$/i, "")) || 8);
  return seconds <= 5 ? 4 : seconds <= 7 ? 6 : 8;
}
function normalizeVeoAspectRatio(value?: string) {
  if (value === "16:9" || value === "9:16") return value;
  return value?.toLowerCase() === "auto" ? "Auto" : undefined;
}

function ensureSeedancePrompt(prompt: string) {
  const value = (prompt || "").trim();
  return value.length >= 3 ? value : `${value}...`.slice(0, 2500);
}

export type KieVideoInput = {
  prompt: string; imageUrls?: string[]; audioUrls?: string[]; model: string;
  aspectRatio?: string; duration: number; resolution: string; generationType?: string; webhook?: string; generateAudio?: boolean; fixedLens?: boolean; webSearch?: boolean;
};

export function extractKieVideoResultUrls(payload: unknown): string[] {
  const urls: string[] = [];
  const pushUrl = (value: unknown) => {
    if (typeof value !== "string") return;
    const candidate = value.trim();
    if (!/^https?:\/\//i.test(candidate)) return;
    try {
      const parsed = new URL(candidate);
      if (/\/api\/kie-video-webhook\/?$/i.test(parsed.pathname)) return;
      if (!urls.includes(candidate)) urls.push(candidate);
    } catch {
      // Ignore malformed provider output.
    }
  };
  const visit = (value: unknown, depth = 0): void => {
    if (depth > 6 || value == null) return;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try { visit(JSON.parse(trimmed), depth + 1); return; } catch {}
      }
      pushUrl(trimmed);
      return;
    }
    if (Array.isArray(value)) return value.forEach((item) => visit(item, depth + 1));
    if (typeof value === "object") {
      const object = value as Record<string, unknown>;
      [
        "resultUrls", "result_urls", "fullResultUrls", "full_result_urls",
        "videoUrls", "video_urls", "videos", "urls", "url", "videoUrl",
        "video_url", "resultUrl", "result_url", "downloadUrl", "download_url",
        "resultJson", "result_json", "response", "output", "data", "info",
      ].forEach((key) => visit(object[key], depth + 1));
    }
  };
  visit(payload);
  return urls;
}

class KieVideoService {
  private key = process.env.KIE_API_KEY || "";
  async uploadImagesToKieCdn(urls: string[]) {
    return Promise.all(urls.map(async (fileUrl) => {
      const storageDomain = process.env.STORAGE_DOMAIN || "";
      if (storageDomain.includes(".r2.dev") && fileUrl.startsWith(storageDomain)) {
        console.info("[video:kie:asset] using public R2 URL directly", { host: new URL(fileUrl).host });
        return fileUrl;
      }
      const response = await fetch("https://kieai.redpandaai.co/api/file-url-upload", {
        method: "POST", headers: { Authorization: `Bearer ${this.key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ fileUrl, uploadPath: "images/video-inputs" }),
      });
      if (!response.ok) return fileUrl;
      const data = await response.json(); return data?.data?.downloadUrl || data?.downloadUrl || fileUrl;
    }));
  }
  async startVideoGeneration(input: KieVideoInput) {
    const model = resolveKieVideoModel(input.model);
    const seedance = isKieSeedanceModel(model);
    const seedance15 = model === KIE_SEEDANCE_1_5_PRO_MODEL;
    const providerPrompt = seedance
      ? ensureSeedancePrompt(input.prompt)
      : input.prompt;
    const seedanceMediaInput = buildSeedanceMediaInput(input.imageUrls, input.audioUrls);
    const endpoint = seedance ? "https://kieai.erweima.ai/api/v1/jobs/createTask" : "https://kieai.erweima.ai/api/v1/veo/generate";
    console.info("[video:kia:start] submitting provider task", { model, apiFamily: seedance ? "kie_jobs_seedance" : "kie_veo31", endpoint: seedance ? "/jobs/createTask" : "/veo/generate", resolution: input.resolution, duration: input.duration, aspectRatio: input.aspectRatio, generationType: input.generationType, imageCount: input.imageUrls?.length || 0, audioCount: input.audioUrls?.length || 0, promptLength: providerPrompt.length, hasWebhook: Boolean(input.webhook) });
    const body = seedance15 ? {
      model,
      callBackUrl: input.webhook,
      input: {
        prompt: providerPrompt,
        ...(input.imageUrls?.length
          ? { input_urls: input.imageUrls.slice(0, 2) }
          : {}),
        aspect_ratio: input.aspectRatio || "16:9",
        resolution: input.resolution,
        duration: Math.max(4, Math.min(12, Math.round(input.duration))),
        fixed_lens: input.fixedLens === true,
        generate_audio: input.generateAudio === true,
        nsfw_checker: true,
      },
    } : seedance ? {
      model, callBackUrl: input.webhook, input: {
        prompt: providerPrompt, aspect_ratio: input.aspectRatio || "16:9", resolution: input.resolution,
        duration: mapSecondsToSeedanceDuration(input.duration),
        ...seedanceMediaInput,
        generate_audio: input.generateAudio !== false,
        web_search: input.webSearch === true,
      },
    } : {
      model, callBackUrl: input.webhook, prompt: providerPrompt, imageUrls: input.imageUrls,
      aspect_ratio: normalizeVeoAspectRatio(input.aspectRatio), duration: input.duration,
      resolution: input.resolution, generationType: input.generationType,
    };
    const response = await fetch(endpoint, { method: "POST", headers: { Authorization: `Bearer ${this.key}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const text = await response.text();
    if (!response.ok) { console.error("[video:kia:start] provider rejected task", { model, status: response.status, errorPreview: text.slice(0, 500) }); throw new Error(`KIE_VIDEO_START_${response.status}: ${text.slice(0, 500)}`); }
    const data = JSON.parse(text); const taskId = data?.data?.taskId || data?.data?.task_id || data?.taskId;
    if (!taskId) { console.error("[video:kia:start] response has no task id", { model, responseKeys: Object.keys(data || {}) }); throw new Error("KIE_VIDEO_START_MISSING_TASK_ID"); }
    console.info("[video:kia:start] provider task accepted", { model, taskId: String(taskId), apiFamily: resolveKieVideoApiFamily(model) });
    return { taskId: String(taskId), family: resolveKieVideoApiFamily(model) };
  }
  async getTaskStatus(taskId: string, family: KieVideoApiFamily) {
    const endpoint = family === "kie_jobs_seedance"
      ? `https://kieai.erweima.ai/api/v1/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`
      : `https://kieai.erweima.ai/api/v1/veo/record-info?taskId=${encodeURIComponent(taskId)}`;
    const response = await fetch(endpoint, { headers: { Authorization: `Bearer ${this.key}` } });
    if (!response.ok) { console.warn("[video:kia:status] provider status request failed", { taskId, family, status: response.status }); throw new Error(`KIE_VIDEO_STATUS_${response.status}`); }
    const raw = await response.json(); const state = String(raw?.data?.state || raw?.data?.successFlag || raw?.data?.status || "").toLowerCase();
    const status = ["success", "succeeded", "completed", "1"].includes(state) ? "completed" : ["failed", "fail", "error", "2", "3"].includes(state) ? "failed" : "processing";
    const urls = extractKieVideoResultUrls(raw); console.info("[video:kia:status] provider status", { taskId, family, status, resultUrlCount: urls.length });
    return {
      status,
      urls,
      error: raw?.data?.errorMessage || raw?.data?.failMsg || raw?.data?.error || raw?.msg,
      errorCode: raw?.data?.errorCode || raw?.data?.failCode || raw?.code,
      raw,
    };
  }
}
export const kieVideoService = new KieVideoService();
