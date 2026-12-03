import { expect, test } from "@playwright/test";

import {
  resolveSeedFastExecutionRecoveryAction,
  VIDEO_STAGE_RETRY_LEASE_MS,
} from "../../services/agnes-seed-fast-chain";
import {
  AGNES_VIDEO_RETRY_LIMIT,
  getAgnesRetryJitterMs,
  parseRetryAfterMs,
  resolveAgnesRetryDelayMs,
} from "../../services/agnes-video-retry-policy";
import { VideoTask, VideoTaskStatus } from "../../types/video-task";
import {
  isAgnesStatusPollCandidate,
  selectVisibleAgnesTask,
} from "../../services/agnes-video-reconciler";
import {
  AGNES_REQUEST_MIN_INTERVAL_MS,
  AGNES_REQUEST_SLOT_KEY,
} from "../../services/agnes-video-request-scheduler";

const nowMs = Date.parse("2026-08-06T12:00:00.000Z");

function task(overrides: Partial<VideoTask> = {}): VideoTask {
  return {
    id: "video-task-1",
    user_uuid: "user-1",
    status: VideoTaskStatus.Processing,
    prompt: "A safe test prompt",
    generation_type: "text_to_video",
    resolution: "480p",
    duration: "4s",
    quality: "standard",
    requested_model_id: "seed-fast-video-1-0",
    model_type: "agnes-video-v2.0",
    provider: "agnes",
    api_family: "agnes_video_v20",
    actual_provider: "agnes",
    actual_model_type: "agnes-video-v2.0",
    actual_api_family: "agnes_video_v20",
    active_external_task_id: null,
    active_attempt_no: 1,
    provider_attempts: [],
    veo_retry_attempt_count: 0,
    veo_retry_claimed_at: null,
    credits_used: 15,
    refund_status: "none",
    created_at: "2026-08-06T11:55:00.000Z",
    updated_at: "2026-08-06T11:55:00.000Z",
    ...overrides,
  };
}

test("successful or actively executing tasks need no recovery", () => {
  expect(
    resolveSeedFastExecutionRecoveryAction(
      task({ active_external_task_id: "agnes-video-id" }),
      { nowMs },
    ),
  ).toBe("none");
  expect(
    resolveSeedFastExecutionRecoveryAction(
      task({ status: VideoTaskStatus.Completed }),
      { nowMs },
    ),
  ).toBe("none");
});

test("an untracked Agnes task is recovered through the retry chain", () => {
  expect(resolveSeedFastExecutionRecoveryAction(task(), { nowMs })).toBe(
    "retry_agnes",
  );
});

test("an uncharged trial expires without starting a provider or refunding credits", () => {
  expect(resolveSeedFastExecutionRecoveryAction(task({ credits_used: 0, request_params: { trial: true } }), { nowMs })).toBe("fail_without_charge");
  expect(resolveSeedFastExecutionRecoveryAction(task({ credits_used: 0, request_params: { trial: true }, updated_at: new Date(nowMs - 5000).toISOString() }), { nowMs, graceMs: 15000 })).toBe("none");
  expect(resolveSeedFastExecutionRecoveryAction(task({ credits_used: 15, request_params: { trial: true } }), { nowMs })).toBe("retry_agnes");
});

test("a fresh retry lease prevents duplicate provider submissions", () => {
  expect(
    resolveSeedFastExecutionRecoveryAction(
      task({
        veo_retry_attempt_count: 1,
        veo_retry_claimed_at: new Date(
          nowMs - VIDEO_STAGE_RETRY_LEASE_MS + 1_000,
        ).toISOString(),
      }),
      { nowMs },
    ),
  ).toBe("none");
});

test("an expired retry lease becomes recoverable", () => {
  expect(
    resolveSeedFastExecutionRecoveryAction(
      task({
        veo_retry_attempt_count: 1,
        veo_retry_claimed_at: new Date(
          nowMs - VIDEO_STAGE_RETRY_LEASE_MS - 1,
        ).toISOString(),
      }),
      { nowMs },
    ),
  ).toBe("retry_agnes");
});

test("an untracked fallback is finalized and refunded instead of polling forever", () => {
  expect(
    resolveSeedFastExecutionRecoveryAction(
      task({
        provider: "kie",
        api_family: "kie_jobs_seedance",
        actual_provider: "kie",
        actual_model_type: "bytedance/seedance-1.5-pro",
        actual_api_family: "kie_jobs_seedance",
      }),
      { nowMs },
    ),
  ).toBe("fail_and_refund");

  expect(
    resolveSeedFastExecutionRecoveryAction(
      task({
        status: VideoTaskStatus.Failed,
        refund_status: "succeeded",
      }),
      { nowMs },
    ),
  ).toBe("none");
});

test("status polling gives a newly-created task a short invisible grace period", () => {
  expect(
    resolveSeedFastExecutionRecoveryAction(
      task({
        created_at: new Date(nowMs - 5_000).toISOString(),
        updated_at: new Date(nowMs - 5_000).toISOString(),
      }),
      { nowMs, graceMs: 15_000 },
    ),
  ).toBe("none");
});

test("Agnes rate limits wait before one invisible retry", () => {
  expect(AGNES_VIDEO_RETRY_LIMIT).toBe(1);
  expect(
    resolveAgnesRetryDelayMs({ status: 429, jitterMs: 2_500 }),
  ).toBe(15_500);
  expect(getAgnesRetryJitterMs(429, () => 0)).toBe(0);
  expect(getAgnesRetryJitterMs(429, () => 1)).toBe(3_000);
});

test("Agnes unavailability uses a shorter backoff and honors Retry-After", () => {
  expect(
    resolveAgnesRetryDelayMs({ status: 503, jitterMs: 1_500 }),
  ).toBe(4_500);
  expect(
    resolveAgnesRetryDelayMs({
      status: 429,
      retryAfterMs: 20_000,
      jitterMs: 500,
    }),
  ).toBe(20_500);
});

test("Retry-After supports seconds and HTTP dates", () => {
  expect(parseRetryAfterMs("12", nowMs)).toBe(12_000);
  expect(
    parseRetryAfterMs("Thu, 06 Aug 2026 12:00:15 GMT", nowMs),
  ).toBe(15_000);
  expect(parseRetryAfterMs("invalid", nowMs)).toBeUndefined();
});

test("only active Agnes tasks enter the shared status scheduler", () => {
  expect(AGNES_REQUEST_MIN_INTERVAL_MS).toBe(13_000);
  expect(AGNES_REQUEST_SLOT_KEY).toBe("agnes:video-api");
  expect(
    isAgnesStatusPollCandidate(
      task({ active_external_task_id: "agnes-video-id" }),
    ),
  ).toBe(true);
  expect(
    isAgnesStatusPollCandidate(
      task({
        active_external_task_id: "kie-task-id",
        actual_provider: "kie",
        actual_api_family: "kie_jobs_seedance",
      }),
    ),
  ).toBe(false);
  expect(
    isAgnesStatusPollCandidate(
      task({
        status: VideoTaskStatus.Completed,
        active_external_task_id: "agnes-video-id",
      }),
    ),
  ).toBe(false);
});

test("page visits opportunistically select the oldest processing Agnes task", () => {
  const completed = task({
    id: "completed",
    status: VideoTaskStatus.Completed,
    created_at: "2026-08-06T10:00:00.000Z",
  });
  const newer = task({
    id: "newer",
    active_external_task_id: "agnes-newer",
    created_at: "2026-08-06T11:00:00.000Z",
  });
  const older = task({
    id: "older",
    active_external_task_id: "agnes-older",
    created_at: "2026-08-06T10:30:00.000Z",
  });
  expect(selectVisibleAgnesTask([completed, newer, older])?.id).toBe("older");
});
