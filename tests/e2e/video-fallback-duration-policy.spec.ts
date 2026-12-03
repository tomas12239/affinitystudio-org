import { expect, test } from "@playwright/test";

import { KIE_SEEDANCE_1_5_PRO_MODEL } from "../../services/kie-video";
import { TRIAL_VIDEO_DURATION } from "../../lib/trial-video-policy";
import {
  findVideoModelById,
  SEED_FAST_VIDEO_MODEL_ID,
} from "../../lib/video-model-config";
import { getVideoFallbackCredits } from "../../lib/video-credit-fallback";
import {
  resolveAgnesDurationSeconds,
  resolveKieSeedanceRetryDuration,
  SEED_FAST_FALLBACK_DURATION_SECONDS,
} from "../../services/seed-fast-video-fallback-policy";

test("Agnes keeps its requested duration while Seedance 1.5 and Grok fallbacks use 4 seconds", () => {
  expect(resolveAgnesDurationSeconds("5s")).toBe(5);
  expect(resolveAgnesDurationSeconds("10s")).toBe(10);
  expect(resolveAgnesDurationSeconds("18s")).toBe(12);

  for (const requestedDuration of [5, 10, 18]) {
    expect(
      resolveKieSeedanceRetryDuration(
        KIE_SEEDANCE_1_5_PRO_MODEL,
        requestedDuration,
      ),
    ).toBe(SEED_FAST_FALLBACK_DURATION_SECONDS);
  }

  expect(SEED_FAST_FALLBACK_DURATION_SECONDS).toBe(4);
});

test("Seed Fast temporarily requests 8 seconds from Agnes", () => {
  expect(TRIAL_VIDEO_DURATION).toBe("8s");
  expect(findVideoModelById(SEED_FAST_VIDEO_MODEL_ID)?.defaultDuration).toBe(
    TRIAL_VIDEO_DURATION,
  );
  expect(resolveAgnesDurationSeconds(TRIAL_VIDEO_DURATION)).toBe(8);
  expect(
    getVideoFallbackCredits({
      model: KIE_SEEDANCE_1_5_PRO_MODEL,
      resolution: "480p",
      duration: TRIAL_VIDEO_DURATION,
      billingContext: "default",
    }),
  ).toBe(15);
  expect(
    resolveKieSeedanceRetryDuration(
      KIE_SEEDANCE_1_5_PRO_MODEL,
      resolveAgnesDurationSeconds(TRIAL_VIDEO_DURATION),
    ),
  ).toBe(4);
});

test("the 4 second override stays scoped to Seed Fast's KIE fallback model", () => {
  expect(
    resolveKieSeedanceRetryDuration("bytedance/seedance-2-fast", 10),
  ).toBe(10);
});
