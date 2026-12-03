import { test, expect } from "@playwright/test";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { resolveSeedFastExecutionRecoveryAction } from "../../services/agnes-seed-fast-chain";
import * as policy from "../../services/agnes-backpressure";

function harness(options: { error?: number; unknown?: boolean; state?: string; age?: number; accepted?: boolean; failSave?: boolean } = {}) {
  let task: any = { id: "q", status: "processing", created_at: new Date(Date.now() - (options.age || 0)).toISOString(), provider_last_state: options.state || "agnes_waiting", provider_next_poll_at: new Date(0).toISOString(), request_params: { durationSeconds: 8, imageUrls: [], agnesAccountId: "secondary" }, resolution: "720p", prompt: "fixture", credits_used: 15, active_external_task_id: options.accepted ? "old-video" : null };
  let submissions = 0, refunds = 0, polls = 0;
  class ProviderError extends Error { constructor(public status: number, public outcomeUnknown = false) { super("fixture"); } }
  const update = async (_: string, v: any) => task = { ...task, ...v };
  const mocks: Record<string, any> = {
    "@/models/video-task": {
      listDueAgnesTasks: async () => task.status === "processing" ? [{ ...task }] : [],
      claimAgnesQueuedTask: async () => {
        if (task.provider_last_state !== "agnes_waiting" || Date.parse(task.provider_next_poll_at) > Date.now()) return null;
        task = { ...task, provider_last_state: "agnes_dispatching" }; return task;
      },
      updateVideoTask: update, findVideoTaskById: async () => task,
    },
    "@/services/agnes-video": { AgnesVideoRequestError: ProviderError, createAgnesVideo: async (v: any) => {
      submissions++; await v.beforeSubmit("secondary");
      if (options.error) throw new ProviderError(options.error, options.unknown);
      return { taskId: "new", videoId: "new", state: "completed", url: "https://example.com/v.mp4" };
    } },
    "@/services/agnes-video-task": {
      recordAgnesTaskCreated: async () => { if (options.failSave) throw new Error("db down"); return update("q", { active_external_task_id: "new" }); },
      applyAgnesVideoStatus: async () => update("q", { status: "completed" }),
    },
    "@/services/video-task-finalizer": { failVideoTaskAndRefundOnce: async () => { if (task.status === "processing") { refunds++; task = { ...task, status: "failed" }; } } },
    "@/services/agnes-video-reconciler": { pollAgnesVideoTask: async () => { polls++; } },
    "@/services/agnes-backpressure": policy,
  };
  const exports: any = {};
  const js = ts.transpileModule(readFileSync("services/agnes-video-queue.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("require", "exports", js)((name: string) => { if (!mocks[name]) throw new Error(name); return mocks[name]; }, exports);
  return { run: exports.runAgnesQueue, state: () => ({ task, submissions, refunds, polls }) };
}

test("overlapping background ticks claim a task once and preserve account ownership", async () => {
  const h = harness(); await Promise.all([h.run(), h.run()]);
  expect(h.state()).toMatchObject({ submissions: 1, refunds: 0, task: { status: "completed", request_params: { agnesAccountId: "secondary" } } });
});
test("429 retains the reservation and schedules backoff instead of immediately repeating", async () => {
  const h = harness({ error: 429 }); await h.run(); await h.run();
  expect(h.state()).toMatchObject({ submissions: 1, refunds: 0, task: { provider_last_state: "agnes_waiting", credits_used: 15 } });
  expect(Date.parse(h.state().task.provider_next_poll_at)).toBeGreaterThan(Date.now() + 25000);
});
test("unknown submission and expired queue refund once without resubmitting", async () => {
  for (const options of [{ error: 503, unknown: true }, { age: policy.AGNES_QUEUE_DEADLINE_MS + 1000 }, { state: "agnes_dispatching" }]) {
    const h = harness(options); await h.run(); await h.run();
    expect(h.state().refunds).toBe(1);
    expect(h.state().submissions).toBe(options.error ? 1 : 0);
  }
});
test("accepted and legacy jobs stay on the existing polling path without queue refunds or resubmission", async () => {
  for (const options of [{ accepted: true }, { accepted: true, age: 60 * 60_000 }, { state: "processing", age: 60 * 60_000 }]) {
    const h = harness(options); await h.run(); await h.run();
    expect(h.state()).toMatchObject({ polls: 0, submissions: 0, refunds: 0 });
  }
});
test("failure to persist an accepted task never permits duplicate generation", async () => {
  const h = harness({ failSave: true }); await h.run(); await h.run();
  expect(h.state()).toMatchObject({ submissions: 1, refunds: 1 });
});
test("backoff is bounded exponentially and honors a longer Retry-After", () => {
  expect([0, 1, 2, 3, 4].map(x => policy.agnesBackoffMs(x))).toEqual([30000,60000,120000,240000,240000]);
  expect(policy.agnesBackoffMs(0, 600000)).toBe(600000);
});

test("internal scheduler endpoint fails closed without the secret or with a wrong secret", async () => {
  let calls = 0;
  const exports: any = {};
  const env: any = {};
  const js = ts.transpileModule(readFileSync("app/api/internal/agnes-reconcile/route.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  new Function("require", "exports", "process", js)(() => ({ runAgnesQueue: async () => { calls++; return { processed: 1 }; } }), exports, { env });
  expect((await exports.POST(new Request("https://example.com", { method: "POST" }))).status).toBe(401);
  env.AGNES_RECONCILE_SECRET = "fixture";
  expect((await exports.POST(new Request("https://example.com", { method: "POST", headers: { authorization: "Bearer wrong" } }))).status).toBe(401);
  expect(calls).toBe(0);
  expect((await exports.POST(new Request("https://example.com", { method: "POST", headers: { authorization: "Bearer fixture" } }))).status).toBe(200);
  expect(calls).toBe(1);
});

test("frontend orphan recovery never resubmits persisted queue or dispatch states", async () => {
  for (const provider_last_state of ["agnes_waiting", "agnes_dispatching"]) {
    expect(resolveSeedFastExecutionRecoveryAction({ status: "processing", provider_last_state, actual_provider: "agnes", actual_api_family: "agnes_video_v20", credits_used: 15 } as any)).toBe("none");
  }
});

test("Worker keeps its fetch handler and invokes reconciliation internally with authentication", async () => {
  const calls: Request[] = [];
  const handler = async (request: Request) => { calls.push(request); return new Response("ok"); };
  const exports: any = {};
  const js = ts.transpileModule(readFileSync("cloudflare-worker.ts", "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("require", "exports", js)(() => ({ __esModule: true, default: { fetch: handler } }), exports);
  expect(exports.default.fetch).toBe(handler);
  await expect(exports.default.scheduled({}, {}, {})).rejects.toThrow("AGNES_RECONCILE_SECRET missing");
  expect(calls).toHaveLength(0);
  await exports.default.scheduled({}, { AGNES_RECONCILE_SECRET: "fixture" }, {});
  expect(calls).toHaveLength(1);
  expect(new URL(calls[0].url).pathname).toBe("/api/internal/agnes-reconcile/");
  expect(calls[0].headers.get("authorization")).toBe("Bearer fixture");
});
