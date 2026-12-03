import { Client } from "@gradio/client";

export type ConnectedFreeImageMode = "text-to-image" | "image-editor";
export type ConnectedFreeImageAspectRatio = "1:1" | "9:16" | "16:9";
export type ConnectedFreeImageModelId =
  | "zimage"
  | "qwen"
  | "qwen-official"
  | "animagine-xl-4"
  | "krea-2-turbo"
  | "flux-klein-9b-kv"
  | "ideogram-4"
  | "qwen-edit-fast"
  | "flux2-klein-9b"
  | "flux2-klein-4b"
  | "ernie";

interface ConnectedImageModelConfig {
  id: ConnectedFreeImageModelId;
  labelKey: string;
  spaceId: string;
  apiName: string;
  timeoutMs: number;
  supportsTextToImage: boolean;
  supportsImageEdit: boolean;
}

const MODEL_CONFIGS: Record<
  ConnectedFreeImageModelId,
  ConnectedImageModelConfig
> = {
  zimage: {
    id: "zimage",
    labelKey: "zimage",
    spaceId: "mrfakename/Z-Image-Turbo",
    apiName: "/generate_image",
    timeoutMs: 180_000,
    supportsTextToImage: true,
    supportsImageEdit: false,
  },
  qwen: {
    id: "qwen",
    labelKey: "qwen",
    spaceId: "mcp-tools/Qwen-Image-Fast",
    apiName: "/generate_image",
    timeoutMs: 180_000,
    supportsTextToImage: true,
    supportsImageEdit: false,
  },
  "qwen-official": {
    id: "qwen-official",
    labelKey: "qwen_official",
    spaceId: "Qwen/Qwen-Image",
    apiName: "/infer",
    timeoutMs: 240_000,
    supportsTextToImage: true,
    supportsImageEdit: false,
  },
  "animagine-xl-4": {
    id: "animagine-xl-4",
    labelKey: "animagine_xl_4",
    spaceId: "Asahina2K/animagine-xl-4.0",
    apiName: "/generate",
    timeoutMs: 240_000,
    supportsTextToImage: true,
    supportsImageEdit: false,
  },
  "krea-2-turbo": {
    id: "krea-2-turbo",
    labelKey: "krea_2_turbo",
    spaceId: "krea/krea-2",
    apiName: "/generate",
    timeoutMs: 180_000,
    supportsTextToImage: true,
    supportsImageEdit: false,
  },
  "flux-klein-9b-kv": {
    id: "flux-klein-9b-kv",
    labelKey: "flux_klein_9b_kv",
    spaceId: "black-forest-labs/FLUX-Klein-9B-KV",
    apiName: "/generate",
    timeoutMs: 240_000,
    supportsTextToImage: true,
    supportsImageEdit: false,
  },
  "ideogram-4": {
    id: "ideogram-4",
    labelKey: "ideogram_4",
    spaceId: "ideogram-ai/Ideogram4",
    apiName: "/generate",
    timeoutMs: 240_000,
    supportsTextToImage: true,
    supportsImageEdit: false,
  },
  "qwen-edit-fast": {
    id: "qwen-edit-fast",
    labelKey: "qwen",
    spaceId: "multimodalart/Qwen-Image-Edit-Fast",
    apiName: "/infer",
    timeoutMs: 180_000,
    supportsTextToImage: false,
    supportsImageEdit: true,
  },
  "flux2-klein-9b": {
    id: "flux2-klein-9b",
    labelKey: "flux2_klein_9b",
    spaceId: "black-forest-labs/FLUX.2-klein-9B",
    apiName: "/generate",
    timeoutMs: 240_000,
    supportsTextToImage: true,
    supportsImageEdit: false,
  },
  "flux2-klein-4b": {
    id: "flux2-klein-4b",
    labelKey: "flux2_klein_4b",
    spaceId: "black-forest-labs/FLUX.2-klein-4B",
    apiName: "/infer",
    timeoutMs: 180_000,
    supportsTextToImage: true,
    supportsImageEdit: false,
  },
  ernie: {
    id: "ernie",
    labelKey: "ernie",
    spaceId: "baidu/ERNIE-Image-Turbo",
    apiName: "/generate_image",
    timeoutMs: 180_000,
    supportsTextToImage: true,
    supportsImageEdit: false,
  },
};

const ASPECT_RATIO_SIZE: Record<
  ConnectedFreeImageAspectRatio,
  { width: number; height: number }
> = {
  "1:1": { width: 1024, height: 1024 },
  "9:16": { width: 720, height: 1280 },
  "16:9": { width: 1280, height: 720 },
};

const ANIMAGINE_SIZE: Record<
  ConnectedFreeImageAspectRatio,
  { width: number; height: number; label: string }
> = {
  "1:1": { width: 1024, height: 1024, label: "1024 x 1024" },
  "9:16": { width: 768, height: 1344, label: "768 x 1344" },
  "16:9": { width: 1344, height: 768, label: "1344 x 768" },
};

const ANIMAGINE_NEGATIVE_PROMPT =
  "lowres, bad anatomy, bad hands, text, error, missing finger, extra digits, cropped, worst quality, low quality, signature, watermark, blurry";

function getSpaceBaseUrl(spaceId: string) {
  return `https://${spaceId.toLowerCase().replace("/", "-")}.hf.space`;
}

function buildSpaceFileUrl(spaceId: string, path: string) {
  if (/^(https?:|blob:|data:)/i.test(path)) return path;
  const normalizedPath = path.startsWith("/")
    ? path
    : `/gradio_api/file=${path}`;
  return `${getSpaceBaseUrl(spaceId)}${normalizedPath}`;
}

function extractImageUrl(data: unknown, spaceId: string): string | null {
  if (!Array.isArray(data)) return null;
  const first = data[0] as any;
  if (typeof first === "string") return buildSpaceFileUrl(spaceId, first);
  if (Array.isArray(first)) {
    const image = first[0];
    const url = image?.url || image?.path || null;
    return url ? buildSpaceFileUrl(spaceId, url) : null;
  }
  const url =
    first?.url ||
    first?.path ||
    first?.image?.url ||
    first?.image?.path ||
    first?.value?.url ||
    first?.value?.path ||
    null;
  return url ? buildSpaceFileUrl(spaceId, url) : null;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null) {
    const value = error as { title?: string; message?: string; error?: string };
    return [value.title, value.message, value.error].filter(Boolean).join(" - ");
  }
  return String(error);
}

async function predictImage({
  model,
  prompt,
  aspectRatio,
  image,
  accessToken,
}: {
  model: ConnectedImageModelConfig;
  prompt: string;
  aspectRatio: ConnectedFreeImageAspectRatio;
  image: File | null;
  accessToken?: string;
}) {
  const size = ASPECT_RATIO_SIZE[aspectRatio];
  const scale = Math.min(1, 1024 / Math.max(size.width, size.height));
  const boundedSize = {
    width: Math.round(size.width * scale),
    height: Math.round(size.height * scale),
  };
  const client = await Client.connect(model.spaceId, {
    ...(accessToken ? {token: accessToken as `hf_${string}`} : {}),
    events: ["data", "status"],
  });
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  try {
    const prediction = (() => {
      switch (model.id) {
        case "zimage":
          return client.predict(model.apiName, {
            prompt,
            height: size.height,
            width: size.width,
            num_inference_steps: 9,
            seed: 42,
            randomize_seed: true,
          });
        case "qwen":
          return client.predict(model.apiName, {
            prompt,
            seed: 0,
            randomize_seed: true,
            aspect_ratio: aspectRatio,
            guidance_scale: 1,
            num_inference_steps: 4,
          });
        case "qwen-official":
          return client.predict(model.apiName, {
            prompt,
            seed: 0,
            randomize_seed: true,
            aspect_ratio: aspectRatio,
            guidance_scale: 4,
            num_inference_steps: 50,
            prompt_enhance: true,
          });
        case "animagine-xl-4": {
          const animagineSize = ANIMAGINE_SIZE[aspectRatio];
          return client.predict(model.apiName, {
            prompt,
            negative_prompt: ANIMAGINE_NEGATIVE_PROMPT,
            seed: 0,
            custom_width: animagineSize.width,
            custom_height: animagineSize.height,
            guidance_scale: 5,
            num_inference_steps: 28,
            sampler: "Euler a",
            aspect_ratio_selector: animagineSize.label,
            style_selector: "(None)",
            use_upscaler: false,
            upscaler_strength: 0.55,
            upscale_by: 1.5,
            add_quality_tags: true,
          });
        }
        case "krea-2-turbo":
          return client.predict(model.apiName, {
            prompt,
            negative_prompt: "",
            model: "Turbo",
            steps: 8,
            guidance: 0,
            width: boundedSize.width,
            height: boundedSize.height,
            seed: 0,
            randomize: true,
          });
        case "flux-klein-9b-kv":
          return client.predict(model.apiName, {
            prompt,
            input_images: [],
            seed: 0,
            randomize_seed: true,
            width: boundedSize.width,
            height: boundedSize.height,
            num_inference_steps: 4,
            prompt_upsampling: false,
          });
        case "ideogram-4":
          return client.predict(model.apiName, {
            prompt,
            mode: "Turbo · 12 steps",
            upsampler: "Ideogram (remote)",
            width: boundedSize.width,
            height: boundedSize.height,
            seed: 0,
            randomize_seed: true,
          });
        case "qwen-edit-fast":
          return client.predict(model.apiName, {
            image,
            prompt,
            seed: 0,
            randomize_seed: true,
            true_guidance_scale: 4,
            num_inference_steps: 8,
            rewrite_prompt: true,
          });
        case "ernie":
          return client.predict(model.apiName, {
            prompt,
            size: "1024x1024",
            seed: -1,
            use_pe: true,
          });
        default:
          return client.predict(model.apiName, {
            prompt,
            mode_choice: "Distilled (4 steps)",
            seed: 0,
            randomize_seed: true,
            width: boundedSize.width,
            height: boundedSize.height,
            num_inference_steps: 4,
            guidance_scale: 1,
            prompt_upsampling: false,
          });
      }
    })();

    const result = await Promise.race([
      prediction,
      new Promise<never>((_, reject) => {
        timeoutId = setTimeout(
          () => reject(new Error("hf_image_timeout")),
          model.timeoutMs,
        );
      }),
    ]);
    const imageUrl = extractImageUrl(result.data, model.spaceId);
    if (!imageUrl) throw new Error("No image URL returned");
    return imageUrl;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    client.close();
  }
}

export function isConnectedFreeImageModelId(
  value: string,
): value is ConnectedFreeImageModelId {
  return value in MODEL_CONFIGS;
}

export function isConnectedFreeImageAspectRatio(
  value: string,
): value is ConnectedFreeImageAspectRatio {
  return value in ASPECT_RATIO_SIZE;
}

export function isConnectedFreeImageMode(
  value: string,
): value is ConnectedFreeImageMode {
  return value === "text-to-image" || value === "image-editor";
}

export async function generateConnectedHfImage({
  mode,
  modelId,
  prompt,
  aspectRatio,
  image,
  accessToken,
}: {
  mode: ConnectedFreeImageMode;
  modelId: ConnectedFreeImageModelId;
  prompt: string;
  aspectRatio: ConnectedFreeImageAspectRatio;
  image: File | null;
  accessToken?: string;
}) {
  const model =
    mode === "image-editor" ? MODEL_CONFIGS["qwen-edit-fast"] : MODEL_CONFIGS[modelId];
  if (mode === "image-editor" && !image) throw new Error("image_required");
  if (mode === "text-to-image" && !model.supportsTextToImage) {
    throw new Error("unsupported_mode");
  }
  if (mode === "image-editor" && !model.supportsImageEdit) {
    throw new Error("unsupported_mode");
  }

  return {
    imageUrl: await predictImage({
      model,
      prompt,
      aspectRatio,
      image,
      accessToken,
    }),
    modelId: model.id,
    labelKey: model.labelKey,
  };
}

export function getHfImageErrorCode(error: unknown): string {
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
  if (/No image URL returned|FileData|parse|decode/i.test(message)) {
    return "image_parse";
  }
  return "generation_failed";
}
