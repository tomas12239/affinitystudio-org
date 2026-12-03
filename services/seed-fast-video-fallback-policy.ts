import { KIE_SEEDANCE_1_5_PRO_MODEL } from "@/services/kie-video";

export const SEED_FAST_FALLBACK_DURATION_SECONDS = 4;
export const AGNES_VIDEO_MAX_DURATION_SECONDS = 12;

export function resolveAgnesDurationSeconds(rawDuration: unknown) {
  const parsed = Number(String(rawDuration || "4").replace(/s$/i, ""));
  const duration = Number.isFinite(parsed) ? parsed : 4;
  return Math.max(4, Math.min(AGNES_VIDEO_MAX_DURATION_SECONDS, duration));
}

export function resolveKieSeedanceRetryDuration(
  modelType: string | null | undefined,
  requestedDuration: number,
) {
  return modelType === KIE_SEEDANCE_1_5_PRO_MODEL
    ? SEED_FAST_FALLBACK_DURATION_SECONDS
    : requestedDuration;
}
