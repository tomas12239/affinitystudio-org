import { Client } from "@gradio/client";

export type ConnectedFreeVideoModelId = "ltx-turbo" | "wan-fast" | "wan-14b";
export type ConnectedFreeVideoAspectRatio = "16:9" | "9:16" | "1:1";

interface ConnectedModelConfig {
  id: ConnectedFreeVideoModelId;
  label: string;
  spaceId: string;
  fallbackSpaceId?: string;
  apiName: string;
  supportsTextToVideo: boolean;
  supportsImageToVideo: boolean;
}

const CONNECTED_MODEL_CONFIGS: Record<
  ConnectedFreeVideoModelId,
  ConnectedModelConfig
> = {
  "ltx-turbo": {
    id: "ltx-turbo",
    label: "LTX 2 Distilled Turbo",
    spaceId: "alexnasa/ltx-2-TURBO",
    apiName: "/generate_video",
    supportsTextToVideo: true,
    supportsImageToVideo: true,
  },
  "wan-fast": {
    id: "wan-fast",
    label: "Wan 2.2 5B Fast",
    spaceId: "KingNish/wan2-2-fast",
    apiName: "/generate_video",
    supportsTextToVideo: true,
    supportsImageToVideo: true,
  },
  "wan-14b": {
    id: "wan-14b",
    label: "Wan 2.2 14B",
    spaceId: "zerogpu-aoti/wan2-2-fp8da-aoti-faster",
    fallbackSpaceId: "luca115/wan2-2-fp8da-aoti-faster",
    apiName: "/generate_video",
    supportsTextToVideo: false,
    supportsImageToVideo: true,
  },
};

const ASPECT_RATIO_SIZE: Record<
  ConnectedFreeVideoAspectRatio,
  { width: number; height: number }
> = {
  "16:9": { width: 1024, height: 576 },
  "9:16": { width: 576, height: 1024 },
  "1:1": { width: 896, height: 896 },
};

function getSpaceBaseUrl(spaceId: string) {
  return `https://${spaceId.toLowerCase().replace("/", "-")}.hf.space`;
}

function buildSpaceFileUrl(spaceId: string, path: string) {
  if (path.startsWith("http")) return path;
  const normalizedPath = path.startsWith("/")
    ? path
    : `/gradio_api/file=${path}`;
  return `${getSpaceBaseUrl(spaceId)}${normalizedPath}`;
}

function extractVideoUrl(data: unknown, spaceId: string): string | null {
  if (!data) return null;
  const value = data as any;
  const item = Array.isArray(value) ? value[0] : value;
  if (typeof item === "string") return item;
  if (item?.video?.url) return item.video.url;
  if (item?.video?.path) return buildSpaceFileUrl(spaceId, item.video.path);
  if (item?.url) return item.url;
  if (item?.video) return extractVideoUrl(item.video, spaceId);
  if (item?.data) return extractVideoUrl(item.data, spaceId);
  if (item?.path) {
    return String(item.path).startsWith("http")
      ? item.path
      : buildSpaceFileUrl(spaceId, item.path);
  }
  return null;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null) {
    const value = error as { title?: string; message?: string; error?: string };
    return [value.title, value.message, value.error].filter(Boolean).join(" - ");
  }
  return String(error);
}

async function predictConnectedVideo({
  model,
  spaceId,
  prompt,
  image,
  size,
  accessToken,
}: {
  model: ConnectedModelConfig;
  spaceId: string;
  prompt: string;
  image: File | null;
  size: { width: number; height: number };
  accessToken: string;
}) {
  const client = await Client.connect(spaceId, {
    token: accessToken as `hf_${string}`,
    events: ["data", "status"],
  });

  try {
    if (model.id === "ltx-turbo") {
      const result = await client.predict(model.apiName, {
        first_frame: image,
        end_frame: null,
        prompt,
        input_video: null,
        generation_mode: image ? "Image-to-Video" : "Text-to-Video",
        enhance_prompt: true,
        seed: 42,
        randomize_seed: true,
        height: size.height,
        width: size.width,
        camera_lora: "No LoRA",
        audio_path: null,
      });
      return extractVideoUrl(result.data, spaceId);
    }

    if (model.id === "wan-14b") {
      const result = await client.predict(model.apiName, {
        input_image: image,
        prompt,
        steps: 12,
        negative_prompt: "blurry, low quality, distorted, ugly",
        duration_seconds: 3.5,
        guidance_scale: 1,
        guidance_scale_2: 3,
        seed: 42,
        randomize_seed: true,
      });
      return extractVideoUrl(result.data, spaceId);
    }

    const result = await client.predict(model.apiName, {
      input_image: image,
      prompt,
      height: size.height,
      width: size.width,
      negative_prompt: "blurry, low quality, distorted, ugly",
      duration_seconds: 3,
      guidance_scale: 0,
      steps: 4,
      seed: 42,
      randomize_seed: true,
    });
    return extractVideoUrl(result.data, spaceId);
  } finally {
    client.close();
  }
}

export function isConnectedFreeVideoModelId(
  value: string,
): value is ConnectedFreeVideoModelId {
  return value in CONNECTED_MODEL_CONFIGS;
}

export function isConnectedFreeVideoAspectRatio(
  value: string,
): value is ConnectedFreeVideoAspectRatio {
  return value in ASPECT_RATIO_SIZE;
}

export async function generateConnectedHfVideo({
  modelId,
  prompt,
  image,
  aspectRatio,
  accessToken,
}: {
  modelId: ConnectedFreeVideoModelId;
  prompt: string;
  image: File | null;
  aspectRatio: ConnectedFreeVideoAspectRatio;
  accessToken: string;
}): Promise<{ videoUrl: string; modelId: ConnectedFreeVideoModelId; modelLabel: string }> {
  const model = CONNECTED_MODEL_CONFIGS[modelId];
  if (image && !model.supportsImageToVideo) throw new Error("unsupported_mode");
  if (!image && !model.supportsTextToVideo) throw new Error("image_required");

  const spaceIds = [model.spaceId, model.fallbackSpaceId].filter(
    (spaceId): spaceId is string => Boolean(spaceId),
  );
  let lastError: unknown;

  for (const spaceId of spaceIds) {
    try {
      const videoUrl = await predictConnectedVideo({
        model,
        spaceId,
        prompt,
        image,
        size: ASPECT_RATIO_SIZE[aspectRatio],
        accessToken,
      });
      if (!videoUrl) throw new Error("No video URL returned");
      return { videoUrl, modelId, modelLabel: model.label };
    } catch (error) {
      lastError = error;
      const message = errorMessage(error);
      if (
        /401|403|unauthori[sz]ed|invalid token|authentication|quota|ZeroGPU|rate.?limit|NSFW|unsafe|flagged|moderation|safety|policy/i.test(
          message,
        )
      ) {
        throw error;
      }
    }
  }

  throw lastError || new Error("Video generation failed");
}

export function getHfGenerationErrorCode(error: unknown): string {
  const message = errorMessage(error);
  if (/401|403|unauthori[sz]ed|invalid token|authentication/i.test(message)) {
    return "hf_connection_expired";
  }
  if (/quota|ZeroGPU|GPU quota|rate.?limit|exceeded your .*quota/i.test(message)) {
    return "hf_quota_exhausted";
  }
  if (/NSFW|unsafe|flagged|moderation|safety|policy/i.test(message)) {
    return "nsfw";
  }
  if (/timeout|sleeping|cold start/i.test(message)) return "timeout";
  return "generation_failed";
}
