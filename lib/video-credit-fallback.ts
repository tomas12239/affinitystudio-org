import { CREDIT_BILLING_CONTEXT } from "@/lib/credit-billing-context";
import { TRIAL_VIDEO_DURATION } from "@/lib/trial-video-policy";
import { KIE_SEEDANCE_1_5_PRO_MODEL } from "@/services/kie-video";

const VEO_COSTS: Record<string, Record<string, number>> = {
  veo3_lite: { "720p": 20, "1080p": 30 },
  veo3_fast: { "720p": 40, "1080p": 50 },
  veo3: { "720p": 180, "1080p": 220 },
};

const GROK_IMAGINE_15_COSTS: Record<string, Record<string, number>> = {
  "480p": { "5s": 15, "10s": 30, "15s": 45 },
  "720p": { "5s": 30, "10s": 60, "15s": 90 },
};

const SEEDANCE_COSTS: Record<string, Record<string, number>> = {
  "bytedance/seedance-2-fast": { "480p": 60, "720p": 140 },
  "bytedance/seedance-2": {
    "480p": 100,
    "720p": 200,
    "1080p": 500,
    "4K": 1000,
  },
};

export function getVideoFallbackCredits(input: {
  model: string;
  resolution: string;
  duration: string;
  billingContext: string;
}) {
  // Paid Seedance 1.5 Pro combinations intentionally remain DB-controlled.
  // This one bootstrap value keeps the free Seed Fast trial tier available
  // until the full credit-rule matrix is provisioned.
  if (input.model === KIE_SEEDANCE_1_5_PRO_MODEL) {
    return ["480p", "720p"].includes(input.resolution) && input.duration === TRIAL_VIDEO_DURATION
      ? 15
      : undefined;
  }

  if (input.billingContext === CREDIT_BILLING_CONTEXT.HOME_SEEDANCE2) {
    const base = SEEDANCE_COSTS[input.model]?.[input.resolution];
    if (base === undefined) return undefined;
    const seconds = Number(input.duration.replace(/s$/i, ""));
    return Math.ceil(base * Math.max(1, (Number.isFinite(seconds) ? seconds : 4) / 4));
  }

  if (input.model === "grok-imagine-video-1-5-preview") {
    return GROK_IMAGINE_15_COSTS[input.resolution]?.[input.duration];
  }

  return VEO_COSTS[input.model]?.[input.resolution];
}
