import { moderateGenerationPrompt, type VideoBrowserSignals } from "./generation-content-safety";

const KIE_LITE_MAX_PROMPT_LENGTH = 600;
const KIE_DEFAULT_MAX_PROMPT_LENGTH = 900;
const COMPLEX_PROMPT_LENGTH = 450;

const SCENE_MARKER_PATTERN =
  /\b(scene|shot|cut to|next|after that|then camera|camera then)\b|镜头|场景|分镜|سکانس|صحنه|сцена/gi;
const TIMELINE_BLOCK_PATTERN =
  /(?:^|\n)\s*(?:\*\*)?\s*\[?\s*(?:\d{1,2}:)?\d{1,2}(?:\.\d+)?\s*(?:s|sec|seconds)?\s*[-–—]\s*(?:\d{1,2}:)?\d{1,2}(?:\.\d+)?\s*(?:s|sec|seconds)?\s*\]?\s*[:：]?/gim;

export function validateKieVideoPrompt(prompt: unknown, modelType: unknown = "", countryCode?: string | null,
  browserSignals?: VideoBrowserSignals) {
  const value = typeof prompt === "string" ? prompt.trim() : "";
  const normalizedModel = typeof modelType === "string" ? modelType.toLowerCase() : "";
  const maxLength = normalizedModel.includes("veo3_lite")
    ? KIE_LITE_MAX_PROMPT_LENGTH
    : KIE_DEFAULT_MAX_PROMPT_LENGTH;
  const promptLength = Array.from(value).length;
  const namedSceneMarkers = Array.from(value.matchAll(SCENE_MARKER_PATTERN)).length;
  const timelineBlocks = Array.from(value.matchAll(TIMELINE_BLOCK_PATTERN)).length;
  const sceneMarkerCount = Math.max(namedSceneMarkers, timelineBlocks);

  if (!value) return { valid: false, error: "missing_prompt" } as const;
  const moderation = moderateGenerationPrompt(value, "video", countryCode, browserSignals);
  if (!moderation.allowed) return { valid: false, error: moderation.error } as const;
  if (promptLength > maxLength) return { valid: false, error: "prompt_too_long_for_video_model" } as const;
  if (normalizedModel.includes("veo3_lite") && promptLength > COMPLEX_PROMPT_LENGTH && sceneMarkerCount >= 2) {
    return { valid: false, error: "prompt_too_complex_for_video_model" } as const;
  }
  return { valid: true, value } as const;
}
