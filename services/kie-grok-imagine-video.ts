export const KIE_GROK_IMAGINE_15_MODEL = "grok-imagine-video-1-5-preview";
export const KIE_GROK_IMAGINE_15_API_FAMILY = "kie_grok_imagine_15";

const KIE_GROK_ASPECT_RATIOS = new Set(["auto", "1:1", "16:9", "9:16", "3:2", "2:3"]);
const KIE_GROK_RESOLUTIONS = new Set(["480p", "720p"]);

export type KieGrokTaskStatus = "waiting" | "processing" | "succeeded" | "failed";

export interface KieGrokCreateInput {
  localTaskId: string;
  attemptNo: number;
  prompt: string;
  imageUrl?: string;
  aspectRatio?: string;
  resolution?: string;
  duration: number;
  callbackUrl: string;
  nsfwChecker?: boolean;
}

export interface KieGrokTaskResult {
  externalTaskId: string;
  status: KieGrokTaskStatus;
  progress?: number;
  videoUrls: string[];
  errorCode?: string;
  errorMessage?: string;
  rawState?: string;
  costTime?: number;
  raw: unknown;
}

export class KieGrokRequestError extends Error {
  readonly outcomeUnknown: boolean;
  readonly statusCode?: number;

  constructor(message: string, options?: { outcomeUnknown?: boolean; statusCode?: number }) {
    super(message);
    this.name = "KieGrokRequestError";
    this.outcomeUnknown = options?.outcomeUnknown === true;
    this.statusCode = options?.statusCode;
  }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : undefined;
}

function toText(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number") return String(value);
  return undefined;
}

function collectVideoUrls(value: unknown): string[] {
  const urls: string[] = [];
  const visit = (current: unknown, depth = 0) => {
    if (current == null || depth > 6) return;
    if (typeof current === "string") {
      const trimmed = current.trim();
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try {
          visit(JSON.parse(trimmed), depth + 1);
          return;
        } catch {
          // Continue as a possible URL.
        }
      }
      if (/^https?:\/\//i.test(trimmed) && !urls.includes(trimmed)) urls.push(trimmed);
      return;
    }
    if (Array.isArray(current)) {
      current.forEach((item) => visit(item, depth + 1));
      return;
    }
    const record = asRecord(current);
    if (!record) return;
    [
      "resultUrls",
      "result_urls",
      "videoUrls",
      "video_urls",
      "urls",
      "url",
      "videoUrl",
      "video_url",
      "resultJson",
      "result_json",
      "output",
      "data",
      "info",
    ].forEach((key) => visit(record[key], depth + 1));
  };

  visit(value);
  return urls;
}

export function parseKieGrokTaskResult(payload: unknown): KieGrokTaskResult {
  const root = asRecord(payload) || {};
  const data = asRecord(root.data) || {};
  const externalTaskId =
    toText(data.taskId) ||
    toText(data.task_id) ||
    toText(root.taskId) ||
    toText(root.task_id) ||
    "";
  const rawState = (
    toText(data.state) ||
    toText(data.status) ||
    toText(root.state) ||
    toText(root.status) ||
    "waiting"
  ).toLowerCase();

  let status: KieGrokTaskStatus = "waiting";
  if (["success", "succeeded", "completed", "complete"].includes(rawState)) status = "succeeded";
  else if (["fail", "failed", "error", "canceled", "cancelled"].includes(rawState)) status = "failed";
  else if (["queuing", "queued", "generating", "processing", "running"].includes(rawState)) status = "processing";

  return {
    externalTaskId,
    status,
    progress: Number.isFinite(Number(data.progress)) ? Number(data.progress) : undefined,
    videoUrls: collectVideoUrls(payload),
    errorCode: toText(data.failCode) || toText(data.errorCode) || toText(data.code) || toText(root.code),
    errorMessage:
      toText(data.failMsg) ||
      toText(data.errorMessage) ||
      toText(data.msg) ||
      toText(root.msg) ||
      toText(root.message),
    rawState,
    costTime: Number.isFinite(Number(data.costTime)) ? Number(data.costTime) : undefined,
    raw: payload,
  };
}

export class KieGrokImagineVideoService implements VideoFallbackProviderAdapter {
  readonly provider = "kie";
  readonly apiFamily = KIE_GROK_IMAGINE_15_API_FAMILY;
  readonly model = KIE_GROK_IMAGINE_15_MODEL;
  private readonly apiKey: string;
  private readonly jobsUrl = "https://kieai.erweima.ai/api/v1/jobs";

  constructor(apiKey: string) {
    this.apiKey = apiKey;
  }

  async createTask(input: KieGrokCreateInput): Promise<string> {
    if (!this.apiKey) throw new KieGrokRequestError("missing_kie_api_key");
    if (!input.prompt.trim()) throw new KieGrokRequestError("missing_prompt");

    const aspectRatio = (input.aspectRatio || "16:9").toLowerCase();
    const resolution = (input.resolution || "720p").toLowerCase();
    if (!KIE_GROK_ASPECT_RATIOS.has(aspectRatio)) {
      throw new KieGrokRequestError(`unsupported_aspect_ratio:${aspectRatio}`);
    }
    if (!KIE_GROK_RESOLUTIONS.has(resolution)) {
      throw new KieGrokRequestError(`unsupported_resolution:${resolution}`);
    }
    if (!Number.isInteger(input.duration) || input.duration < 1 || input.duration > 15) {
      throw new KieGrokRequestError(`unsupported_duration:${input.duration}`);
    }

    const requestBody = {
      model: KIE_GROK_IMAGINE_15_MODEL,
      input: {
        prompt: input.prompt,
        ...(input.imageUrl ? { image_urls: [input.imageUrl] } : {}),
        aspect_ratio: aspectRatio,
        resolution,
        duration: input.duration,
        nsfw_checker: input.nsfwChecker ?? true,
      },
      callBackUrl: input.callbackUrl,
    };

    console.info("[VideoFallback]", {
      event: "grok_create_request",
      localTaskId: input.localTaskId,
      attemptNo: input.attemptNo,
      provider: "kie",
      apiFamily: KIE_GROK_IMAGINE_15_API_FAMILY,
      model: KIE_GROK_IMAGINE_15_MODEL,
      promptLength: input.prompt.length,
      hasImage: Boolean(input.imageUrl),
      aspectRatio,
      resolution,
      duration: input.duration,
      hasCallback: Boolean(input.callbackUrl),
    });

    let response: Response;
    try {
      response = await fetch(`${this.jobsUrl}/createTask`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      throw new KieGrokRequestError(
        `grok_create_network_error:${error instanceof Error ? error.message : String(error)}`,
        { outcomeUnknown: true }
      );
    }

    const responseText = await response.text();
    let payload: unknown;
    try {
      payload = responseText ? JSON.parse(responseText) : {};
    } catch {
      payload = {};
    }

    if (!response.ok) {
      console.warn("[VideoFallback]", {
        event: "grok_create_rejected",
        localTaskId: input.localTaskId,
        attemptNo: input.attemptNo,
        statusCode: response.status,
      });
      throw new KieGrokRequestError(`grok_create_rejected:${response.status}`, {
        statusCode: response.status,
      });
    }

    const root = asRecord(payload) || {};
    const data = asRecord(root.data) || {};
    const taskId = toText(data.taskId) || toText(data.task_id) || toText(root.taskId) || toText(root.task_id);
    if (!taskId) {
      const apiCode = Number(root.code);
      if (Number.isFinite(apiCode) && apiCode !== 200) {
        throw new KieGrokRequestError(`grok_create_rejected:${apiCode}`, {
          statusCode: apiCode,
        });
      }
      throw new KieGrokRequestError("grok_create_missing_task_id", { outcomeUnknown: true });
    }

    console.info("[VideoFallback]", {
      event: "grok_create_accepted",
      localTaskId: input.localTaskId,
      attemptNo: input.attemptNo,
      externalTaskId: taskId,
    });

    return taskId;
  }

  async getTaskStatus(taskId: string): Promise<KieGrokTaskResult> {
    if (!this.apiKey) throw new Error("missing_kie_api_key");
    const response = await fetch(`${this.jobsUrl}/recordInfo?taskId=${encodeURIComponent(taskId)}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${this.apiKey}` },
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) throw new Error(`grok_status_query_failed:${response.status}`);
    return parseKieGrokTaskResult(await response.json());
  }
}

export const kieGrokImagineVideoService = new KieGrokImagineVideoService(
  process.env.KIE_API_KEY || ""
);
import type { VideoFallbackProviderAdapter } from "@/services/video-fallback-provider-contract";
