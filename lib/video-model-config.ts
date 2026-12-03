import { TRIAL_VIDEO_DURATION } from "@/lib/trial-video-policy";

export type VideoMode = "text_to_video" | "image_to_video";
export type VideoApiFamily =
  | "kie_veo31"
  | "kie_jobs_seedance"
  | "kie_grok_imagine_15"
  | "agnes_video_v20";

const SEEDANCE_FAST_REFERENCE_AUDIO_EXTENSIONS = new Set(["mp3", "mpeg", "wav"]);
const SEEDANCE_FAST_REFERENCE_AUDIO_MIME_TYPES = new Set([
  "audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/vnd.wave",
]);
const SEEDANCE_STANDARD_REFERENCE_AUDIO_EXTENSIONS = new Set([
  ...SEEDANCE_FAST_REFERENCE_AUDIO_EXTENSIONS, "aac", "mp4", "ogg",
]);
const SEEDANCE_STANDARD_REFERENCE_AUDIO_MIME_TYPES = new Set([
  ...SEEDANCE_FAST_REFERENCE_AUDIO_MIME_TYPES, "audio/aac", "audio/mp4", "audio/ogg",
]);

function mediaExtension(value: string) {
  const path = value.split(/[?#]/, 1)[0] || "";
  return path.split(".").pop()?.toLowerCase() || "";
}

export function isSupportedSeedanceReferenceAudioFile(name: string, mimeType: string, modelType = "bytedance/seedance-2-fast") {
  const standard = modelType === "bytedance/seedance-2";
  const extensions = standard ? SEEDANCE_STANDARD_REFERENCE_AUDIO_EXTENSIONS : SEEDANCE_FAST_REFERENCE_AUDIO_EXTENSIONS;
  const mimeTypes = standard ? SEEDANCE_STANDARD_REFERENCE_AUDIO_MIME_TYPES : SEEDANCE_FAST_REFERENCE_AUDIO_MIME_TYPES;
  const normalizedMime = mimeType.trim().toLowerCase();
  return extensions.has(mediaExtension(name)) && (!normalizedMime || mimeTypes.has(normalizedMime));
}

export function isSupportedSeedanceReferenceAudioUrl(value: string, modelType = "bytedance/seedance-2-fast") {
  try {
    const extensions = modelType === "bytedance/seedance-2"
      ? SEEDANCE_STANDARD_REFERENCE_AUDIO_EXTENSIONS
      : SEEDANCE_FAST_REFERENCE_AUDIO_EXTENSIONS;
    return extensions.has(mediaExtension(new URL(value).pathname));
  } catch {
    return false;
  }
}

export function seedanceReferenceAudioAccept(modelType: string) {
  return modelType === "bytedance/seedance-2"
    ? ".mp3,.mpeg,.wav,.aac,.mp4,.ogg,audio/mpeg,audio/wav,audio/x-wav,audio/aac,audio/mp4,audio/ogg"
    : ".mp3,.mpeg,.wav,audio/mpeg,audio/wav,audio/x-wav";
}

export function buildSeedanceMediaInput(imageUrls?: string[], audioUrls?: string[]) {
  const images = imageUrls?.filter(Boolean) || [];
  const audios = audioUrls?.filter(Boolean) || [];
  const imageInput = !images.length
    ? {}
    : images.length === 1 && !audios.length
      ? { first_frame_url: images[0] }
      : { reference_image_urls: images };
  return { ...imageInput, ...(audios.length ? { reference_audio_urls: audios } : {}) };
}

export const SEED_FAST_VIDEO_MODEL_ID = "seed-fast-video-1-0";
export const SEEDANCE_2_5_VIDEO_MODEL_ID = "seedance-2-5";

export type VideoModelConfig = {
  // Product-facing identity. This is what the client sends and the task stores.
  id: string;
  label: string;
  // Provider routing identity. Multiple product models may intentionally share it.
  modelType: string;
  apiFamily: VideoApiFamily;
  billingContext: "default" | "home_seedance2";
  resolutions: string[];
  defaultResolution?: string;
  aspectRatios: string[];
  durations: string[];
  defaultDuration?: string;
  maxImages: number;
  supportsStartEndFrames: boolean;
  supportsAudioReference: boolean;
};

export const VIDEO_MODELS: VideoModelConfig[] = [
  { id: SEED_FAST_VIDEO_MODEL_ID, label: "Seed Fast Video", modelType: "bytedance/seedance-1.5-pro", apiFamily: "kie_jobs_seedance", billingContext: "default", resolutions: ["720p"], defaultResolution: "720p", aspectRatios: ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"], durations: ["4s", "5s", "6s", "7s", "8s", "9s", "10s", "11s", "12s"], defaultDuration: TRIAL_VIDEO_DURATION, maxImages: 2, supportsStartEndFrames: true, supportsAudioReference: false },
  { id: "seedance-2-fast", label: "Seedance 2.0 Fast", modelType: "bytedance/seedance-2-fast", apiFamily: "kie_jobs_seedance", billingContext: "home_seedance2", resolutions: ["480p", "720p"], defaultResolution: "720p", aspectRatios: ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"], durations: ["4s", "5s", "6s", "7s", "8s", "9s", "10s", "11s", "12s", "13s", "14s", "15s"], maxImages: 9, supportsStartEndFrames: false, supportsAudioReference: true },
  { id: "seedance-2", label: "Seedance 2.0", modelType: "bytedance/seedance-2", apiFamily: "kie_jobs_seedance", billingContext: "home_seedance2", resolutions: ["480p", "720p", "1080p", "4K"], defaultResolution: "720p", aspectRatios: ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"], durations: ["4s", "5s", "6s", "7s", "8s", "9s", "10s", "11s", "12s", "13s", "14s", "15s"], maxImages: 9, supportsStartEndFrames: false, supportsAudioReference: true },
  { id: SEEDANCE_2_5_VIDEO_MODEL_ID, label: "Seedance 2.5", modelType: "bytedance/seedance-2-fast", apiFamily: "kie_jobs_seedance", billingContext: "home_seedance2", resolutions: ["480p", "720p"], defaultResolution: "720p", aspectRatios: ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"], durations: ["4s", "5s", "6s", "7s", "8s", "9s", "10s", "11s", "12s", "13s", "14s", "15s"], maxImages: 9, supportsStartEndFrames: false, supportsAudioReference: true },
  { id: "veo-3-1-lite", label: "Veo 3.1 Lite", modelType: "veo3_lite", apiFamily: "kie_veo31", billingContext: "default", resolutions: ["720p", "1080p"], aspectRatios: ["16:9", "9:16", "auto"], durations: ["4s", "6s", "8s"], maxImages: 2, supportsStartEndFrames: true, supportsAudioReference: false },
  { id: "gemini-omni-flash", label: "Gemini Omni Flash", modelType: "veo3_lite", apiFamily: "kie_veo31", billingContext: "default", resolutions: ["720p", "1080p"], aspectRatios: ["16:9", "9:16", "auto"], durations: ["4s", "6s", "8s"], maxImages: 2, supportsStartEndFrames: true, supportsAudioReference: false },
  { id: "veo-3-1-fast", label: "Veo 3.1 Fast", modelType: "veo3_fast", apiFamily: "kie_veo31", billingContext: "default", resolutions: ["720p", "1080p"], aspectRatios: ["16:9", "9:16", "auto"], durations: ["4s", "6s", "8s"], maxImages: 2, supportsStartEndFrames: true, supportsAudioReference: false },
  { id: "veo-3-1-quality", label: "Veo 3.1 Quality", modelType: "veo3", apiFamily: "kie_veo31", billingContext: "default", resolutions: ["720p", "1080p"], aspectRatios: ["16:9", "9:16", "auto"], durations: ["4s", "6s", "8s"], maxImages: 2, supportsStartEndFrames: true, supportsAudioReference: false },
];

export function findVideoModel(modelType: string) {
  return VIDEO_MODELS.find((model) => model.modelType === modelType);
}

export function findVideoModelById(modelId: string) {
  return VIDEO_MODELS.find((model) => model.id === modelId);
}
