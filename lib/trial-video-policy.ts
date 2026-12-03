export const TRIAL_VIDEO_GENERATION_CREDITS = 15;
export const IMAGE_GENERATION_CREDITS = 10;
export const TRIAL_VIDEO_MAX_GENERATIONS = 2;
export const TRIAL_VIDEO_RESOLUTION = "720p";
// Temporary Seed Fast primary duration switch. Agnes follows this requested
// duration; downstream Seedance 1.5/Grok fallbacks remain fixed at 4 seconds.
export const TRIAL_VIDEO_DURATION = "8s";

export type TrialVideoBalanceTier = "video" | "image" | "upgrade";

/** Countries where an unpaid user may not spend starter credits on video. */
const TRIAL_VIDEO_BLOCKED_COUNTRY_CODES = new Set([
  "IN", // India
  "ID", // Indonesia
  "VN", // Vietnam
  "PH", // Philippines
  "EG", // Egypt
  "MM", // Myanmar
  "KH", // Cambodia
]);

export function normalizeCountryCode(countryCode?: string | null) {
  return countryCode?.trim().toUpperCase() || "";
}

export function isTrialVideoCountry(countryCode?: string | null) {
  const normalizedCountryCode = normalizeCountryCode(countryCode);
  if (!normalizedCountryCode) return false;
  return !TRIAL_VIDEO_BLOCKED_COUNTRY_CODES.has(normalizedCountryCode);
}

export function getTrialVideoBalanceTier(
  availableCredits: number,
  videoCredits = TRIAL_VIDEO_GENERATION_CREDITS,
): TrialVideoBalanceTier {
  if (availableCredits >= videoCredits) return "video";
  if (availableCredits >= IMAGE_GENERATION_CREDITS) return "image";
  return "upgrade";
}

export function getVideoTrialPolicy(countryCode?: string | null, paid = false) {
  if (paid || !isTrialVideoCountry(countryCode)) return null;
  return {
    modelId: "seed-fast-video-1-0",
    resolution: TRIAL_VIDEO_RESOLUTION,
    duration: TRIAL_VIDEO_DURATION,
    credits: TRIAL_VIDEO_GENERATION_CREDITS,
    maxGenerations: TRIAL_VIDEO_MAX_GENERATIONS,
  };
}
