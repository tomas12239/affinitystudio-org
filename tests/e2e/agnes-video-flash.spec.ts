import { test, expect } from "@playwright/test";
import ts from "typescript";
import { readFileSync } from "node:fs";

function adapter(responses: Array<{ status?: number; body?: object | null; error?: Error }> = [], backup?: string, denyPrimary = false, retryQueueFull = false) {
  const cooldowns: string[] = [];
  const slots: string[] = [];
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const exports: any = {};
  const js = ts.transpileModule(readFileSync("services/agnes-video.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const fetchMock = async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = responses.shift() || { body: { video_id: "video-1", task_id: "task-1", status: "queued" } };
    if (next.error) throw next.error;
    return new Response(JSON.stringify(next.body), { status: next.status || 200 });
  };
  new Function("require", "exports", "fetch", "process", js)(
    () => ({ parseRetryAfterMs: () => undefined, agnesBackoffMs: () => 30000, coolDownAgnesAccount: async (account: string) => { cooldowns.push(account); }, requireAgnesSubmissionSlot: async (account: string) => { slots.push(account); if (denyPrimary && account === "primary") throw new exports.AgnesVideoRequestError("local limit", 429); } }), exports, fetchMock,
    { env: { AGNES_TOKEN_PLAN_API_KEY: "fixture-plan", AGNES_API_KEY: "fixture-default", AGNES_TOKEN_PLAN_BACKUP_API_KEY: backup, AGNES_RETRY_QUEUE_FULL: String(retryQueueFull) } },
  );
  return { api: exports, calls, slots, cooldowns };
}
const input = { prompt: "Ocean sunrise", imageUrls: [] as string[], resolution: "720p", aspectRatio: "16:9", durationSeconds: 8 };

test("Flash submits the documented text and first/last-frame payloads with Plan credentials", async () => {
  for (const images of [[], ["https://example.com/first.png"], ["https://example.com/first.png", "https://example.com/last.png"]]) {
    const h = adapter();
    expect(await h.api.createAgnesVideo({ ...input, imageUrls: images })).toMatchObject({ videoId: "video-1", state: "queued" });
    expect(h.calls).toHaveLength(1);
    expect(h.calls[0].init.headers).toMatchObject({ Authorization: "Bearer fixture-plan" });
    expect(JSON.parse(String(h.calls[0].init.body))).toEqual({ model: "agnes-video-2.5-flash", prompt: input.prompt, seconds: "8", size: "720P", aspect_ratio: "16:9", mode: images.length ? "keyframe" : "text", ...(images[0] ? { first_frame: images[0] } : {}), ...(images[1] ? { last_frame: images[1] } : {}) });
  }
});

test("Flash rejects invalid duration and resolution before submitting", async () => {
  const h = adapter();
  for (const patch of [{ durationSeconds: 18 }, { durationSeconds: 8.5 }, { resolution: "1080p" }]) {
    await expect(h.api.createAgnesVideo({ ...input, ...patch })).rejects.toMatchObject({ status: 400 });
  }
  expect(h.calls).toHaveLength(0);
});

test("Flash keeps provider errors and does not silently retry submissions", async () => {
  const h = adapter([{ status: 429, body: { detail: "rate limited" } }]);
  await expect(h.api.createAgnesVideo(input)).rejects.toMatchObject({ status: 429, message: "rate limited" });
  expect(h.calls).toHaveLength(1);
});

test("queries use each task's model and preserve legacy 404 lookup", async () => {
  const h = adapter([{ body: { status: "completed", metadata: { url: "https://example.com/video.mp4" } } }, { status: 404, body: {} }, { body: { status: "queued" } }]);
  expect(await h.api.getAgnesVideoStatus("new-video")).toMatchObject({ state: "completed", url: "https://example.com/video.mp4" });
  await h.api.getAgnesVideoStatus("old-video", "old-task", "agnes-video-v2.0");
  expect(h.calls.map(c => c.url)).toEqual([
    "https://apihub.agnes-ai.com/agnesapi?video_id=new-video&model_name=agnes-video-2.5-flash",
    "https://apihub.agnes-ai.com/agnesapi?video_id=old-video&model_name=agnes-video-v2.0",
    "https://apihub.agnes-ai.com/v1/videos/old-task",
  ]);
});


test("only a rejected submission switches accounts and persists ownership before dispatch", async () => {
  const h = adapter([{ status: 429, body: { detail: "limited" } }], "fixture-backup");
  const owners: string[] = [];
  const result = await h.api.createAgnesVideo({ ...input, beforeSubmit: async (account: string) => {
    expect(h.calls).toHaveLength(owners.length);
    owners.push(account);
  } });
  expect(result.accountId).toBe("secondary");
  expect(owners).toEqual(["primary", "secondary"]);
  expect(h.slots).toEqual(owners);
  expect(h.calls.map(c => (c.init.headers as any).Authorization)).toEqual(["Bearer fixture-plan", "Bearer fixture-backup"]);
});

test("ambiguous submissions never repeat or switch to the backup account", async () => {
  for (const response of [{ error: new TypeError("fetch failed") }, { status: 503, body: {} }, { status: 408, body: {} }, { body: null }, { body: {} }]) {
    const h = adapter([response], "fixture-backup");
    await expect(h.api.createAgnesVideo(input)).rejects.toMatchObject({ outcomeUnknown: true });
    expect(h.calls).toHaveLength(1);
  }
});

test("both limited accounts stop after two calls and duplicate credentials are not retried", async () => {
  const h = adapter([{ status: 429, body: {} }, { status: 429, body: {} }], "fixture-backup");
  await expect(h.api.createAgnesVideo(input)).rejects.toMatchObject({ status: 429 });
  expect(h.calls).toHaveLength(2);
  const same = adapter([{ status: 429, body: {} }], "fixture-plan");
  await expect(same.api.createAgnesVideo(input)).rejects.toMatchObject({ status: 429 });
  expect(same.calls).toHaveLength(1);
});

test("local account throttle permits backup but failed ownership persistence prevents submission", async () => {
  const h = adapter([], "fixture-backup", true);
  expect((await h.api.createAgnesVideo(input)).accountId).toBe("secondary");
  expect(h.calls).toHaveLength(1);
  const failed = adapter([], "fixture-backup");
  await expect(failed.api.createAgnesVideo({ ...input, beforeSubmit: async () => { throw new Error("db unavailable"); } })).rejects.toThrow("db unavailable");
  expect(failed.calls).toHaveLength(0);
});

test("secondary task queries and legacy lookup always use their owning credential", async () => {
  const h = adapter([{ status: 404, body: {} }, { body: { status: "queued" } }, { error: new TypeError("timeout") }], "fixture-backup");
  await h.api.getAgnesVideoStatus("video", "task", "agnes-video-v2.0", "secondary");
  await expect(h.api.getAgnesVideoStatus("video", "task", "agnes-video-v2.0", "secondary")).rejects.toThrow();
  expect(h.calls).toHaveLength(3);
  expect(h.calls.every(c => (c.init.headers as any).Authorization === "Bearer fixture-backup")).toBe(true);
});


test("queue-full retries require explicit provider confirmation and do not include accepted responses", async () => {
  const response = { status: 503, body: { detail: "video queue is full, please retry later" } };
  const disabled = adapter([response], "fixture-backup");
  await expect(disabled.api.createAgnesVideo(input)).rejects.toMatchObject({ outcomeUnknown: true });
  expect(disabled.calls).toHaveLength(1);
  const enabled = adapter([response], "fixture-backup", false, true);
  expect((await enabled.api.createAgnesVideo(input)).accountId).toBe("secondary");
  expect(enabled.cooldowns).toEqual(["primary"]);
  const accepted = adapter([{ status: 503, body: { ...response.body, video_id: "accepted" } }], "fixture-backup", false, true);
  await expect(accepted.api.createAgnesVideo(input)).rejects.toMatchObject({ outcomeUnknown: true });
  expect(accepted.calls).toHaveLength(1);
});
