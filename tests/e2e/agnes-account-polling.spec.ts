import { test, expect } from "@playwright/test";
import ts from "typescript";
import { readFileSync } from "node:fs";

function load(file: string, mocks: Record<string, any>) {
  const exports: any = {};
  const js = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function("require", "exports", js)((name: string) => {
    if (!(name in mocks)) throw new Error(`Unexpected dependency: ${name}`);
    return mocks[name];
  }, exports);
  return exports;
}
class ProviderError extends Error {
  constructor(public status?: number, public retryAfterMs?: number) { super("fixture timeout or limit"); }
}

test("scheduler has independent account slots and preserves the legacy primary key", async () => {
  const calls: any[] = [];
  const api = load("services/agnes-video-request-scheduler.ts", {
    "@/models/video-task": { claimProviderRequestSlot: async (v: any) => { calls.push(v); return true; } },
    "@/services/agnes-video": { AgnesVideoRequestError: ProviderError },
  });
  await api.tryClaimAgnesRequestSlot();
  await api.tryClaimAgnesRequestSlot("secondary");
  expect(calls).toEqual([
    { providerKey: "agnes:video-api", minIntervalMs: 13000 },
    { providerKey: "agnes:video-api:secondary", minIntervalMs: 13000 },
  ]);
});

for (const owner of [undefined, "secondary"]) {
  test(`polling ${owner || "legacy primary"} retries timeout and 429 on the same task without a new generation`, async () => {
    let task: any = { id: "local", status: "processing", actual_provider: "agnes", actual_api_family: "agnes_video_v20", active_external_task_id: "existing-video", actual_model_type: "agnes-video-2.5-flash", active_attempt_no: 1, created_at: new Date().toISOString(), request_params: { agnesAccountId: owner } };
    const slots: string[] = [];
    const queries: any[] = [];
    let failure: ProviderError | undefined = new ProviderError();
    let allowClaim = true;
    const api = load("services/agnes-video-reconciler.ts", {
      "@/models/video-task": {
        claimVideoProviderPoll: async () => allowClaim ? task : null,
        findVideoTaskById: async () => task,
        updateVideoTask: async (_id: string, update: any) => task = { ...task, ...update },
      },
      "@/services/agnes-video": { AGNES_VIDEO_PROVIDER: "agnes", AGNES_VIDEO_API_FAMILY: "agnes_video_v20", AgnesVideoRequestError: ProviderError,
        getAgnesVideoStatus: async (...args: any[]) => { queries.push(args); if (failure) throw failure; return { state: "completed", url: "https://example.com/video.mp4" }; } },
      "@/services/agnes-video-task": { applyAgnesVideoStatus: async (_task: any, result: any) => task = { ...task, status: result.state } },
      "@/services/agnes-seed-fast-chain": { handleAgnesStageFailure: () => { throw new Error("must not submit again or switch provider"); } },
      "@/services/agnes-video-retry-policy": { resolveAgnesRetryDelayMs: ({ retryAfterMs }: any) => retryAfterMs || 13000 },
      "@/services/video-fallback-observability": { sanitizeProviderText: String },
      "@/types/video-task": { VideoTaskStatus: { Processing: "processing" } },
      "@/services/agnes-video-request-scheduler": { AGNES_REQUEST_MIN_INTERVAL_MS: 13000, tryClaimAgnesRequestSlot: async (account: string) => { slots.push(account); return true; } },
    });
    await api.pollAgnesVideoTask(task, "frontend");
    expect(task.provider_poll_failures).toBe(1);
    failure = new ProviderError(429, 60000);
    const before = Date.now();
    await api.pollAgnesVideoTask(task, "page");
    expect(Date.parse(task.provider_next_poll_at)).toBeGreaterThanOrEqual(before + 60000);
    expect(task.provider_poll_failures).toBe(2);
    allowClaim = false;
    await api.pollAgnesVideoTask(task, "frontend");
    expect(queries).toHaveLength(2);
    allowClaim = true;
    failure = undefined;
    await api.pollAgnesVideoTask(task, "frontend");
    expect(task.status).toBe("completed");
    expect(slots).toEqual(Array(3).fill(owner || "primary"));
    expect(queries.every(args => args[0] === "existing-video" && args[3] === (owner || "primary"))).toBe(true);
  });
}

test("database cooldown extension cannot shorten an existing provider cooldown", async () => {
  let until = new Date(Date.now() + 600000).toISOString();
  const original = until;
  const db: any = {
    upsert: async () => ({ error: null }),
    update: (row: any) => ({ eq: () => ({ lt: async (_key: string, next: string) => {
      if (until < next) until = row.next_allowed_at;
      return { error: null };
    } }) }),
  };
  const api = load("models/video-task.ts", {
    "@/models/db": { getSupabaseClient: () => ({ from: () => db }), getTableName: (n: string) => n },
    "@/types/video-task": { VideoTaskStatus: { Processing: "processing" } },
  });
  await api.extendProviderCooldown("agnes:video-api", 30000);
  expect(until).toBe(original);
  await api.extendProviderCooldown("agnes:video-api", 1200000);
  expect(until > original).toBe(true);
});

test("database queue claim rejects stale or already-dispatched rows", async () => {
  let row: any = { id: "q", status: "processing", provider_last_state: "agnes_waiting", active_external_task_id: null, provider_next_poll_at: new Date(0).toISOString() };
  const api = load("models/video-task.ts", {
    "@/models/db": { getTableName: (n: string) => n, getSupabaseClient: () => ({ from: () => {
      let changes: any; const predicates: Array<(r: any) => boolean> = [];
      const q: any = {
        update: (v: any) => { changes = v; return q; },
        eq: (key: string, value: any) => { predicates.push(r => r[key] === value); return q; },
        is: (key: string, value: any) => { predicates.push(r => r[key] === value); return q; },
        lte: (key: string, value: string) => { predicates.push(r => r[key] <= value); return q; },
        select: () => q,
        maybeSingle: async () => { if (!predicates.every(p => p(row))) return { data: null }; row = { ...row, ...changes }; return { data: { ...row } }; },
      }; return q;
    } }) },
    "@/types/video-task": { VideoTaskStatus: { Processing: "processing" } },
  });
  const stale = { ...row };
  const results = await Promise.all([api.claimAgnesQueuedTask(stale), api.claimAgnesQueuedTask(stale)]);
  expect(results.filter(Boolean)).toHaveLength(1);
  expect(row.provider_last_state).toBe("agnes_dispatching");
});

test("retry selection excludes accepted jobs and unrelated legacy processing rows", async () => {
  const base = { status: "processing", actual_provider: "agnes", actual_api_family: "agnes_video_v20", credits_used: 15, active_external_task_id: null, provider_last_state: "agnes_waiting", provider_next_poll_at: new Date(0).toISOString() };
  const rows = [
    { ...base, id: "waiting" },
    { ...base, id: "dispatch", provider_last_state: "agnes_dispatching" },
    { ...base, id: "accepted", active_external_task_id: "video" },
    { ...base, id: "legacy", provider_last_state: "processing" },
    { ...base, id: "later", provider_next_poll_at: new Date(Date.now() + 600000).toISOString() },
  ];
  const predicates: Array<(r: any) => boolean> = [];
  const q: any = {
    select: () => q, order: () => q,
    eq: (k: string, v: any) => { predicates.push(r => r[k] === v); return q; },
    is: (k: string, v: any) => { predicates.push(r => r[k] === v); return q; },
    in: (k: string, v: any[]) => { predicates.push(r => v.includes(r[k])); return q; },
    gt: (k: string, v: number) => { predicates.push(r => r[k] > v); return q; },
    lte: (k: string, v: string) => { predicates.push(r => r[k] <= v); return q; },
    limit: async () => ({ data: rows.filter(r => predicates.every(p => p(r))) }),
  };
  const api = load("models/video-task.ts", {
    "@/models/db": { getSupabaseClient: () => ({ from: () => q }), getTableName: (n: string) => n },
    "@/types/video-task": { VideoTaskStatus: { Processing: "processing" } },
  });
  expect((await api.listDueAgnesTasks()).map((r: any) => r.id)).toEqual(["waiting", "dispatch"]);
});
