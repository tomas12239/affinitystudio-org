import { test, expect } from "@playwright/test";
import ts from "typescript";
import { readFileSync } from "node:fs";

function harness(reservationWins = false) {
  let row: any = { id: "trial", status: "processing", credits_used: 0, request_params: { trial: true }, active_external_task_id: null, actual_provider: "agnes", actual_api_family: "agnes_video_v20", updated_at: "2026-01-01T00:00:00Z" };
  let updates = 0;
  const provider = { AGNES_VIDEO_PROVIDER: "agnes", AGNES_VIDEO_API_FAMILY: "agnes_video_v20" };
  const db = { getTableName: (n: string) => n, getSupabaseClient: () => ({ from: () => {
    let changes: any; const predicates: Array<(r: any) => boolean> = [];
    const query: any = {
      update: (v: any) => { changes = v; return query; },
      eq: (k: string, v: any) => { predicates.push(r => r[k] === v); return query; },
      is: (k: string, v: any) => { predicates.push(r => r[k] === v); return query; },
      contains: (k: string, v: any) => { predicates.push(r => Object.entries(v).every(([key, value]) => r[k]?.[key] === value)); return query; },
      select: () => query,
      maybeSingle: async () => {
        if (changes && reservationWins) row = { ...row, credits_used: 15 };
        if (!predicates.every(p => p(row))) return { data: null };
        if (changes) { updates++; row = { ...row, ...changes }; }
        return { data: { ...row } };
      },
    }; return query;
  } }) };
  const types = { VideoTaskStatus: { Processing: "processing", Failed: "failed" } };
  function load(file: string, mocks: Record<string, any>) {
    const output = {};
    const js = ts.transpileModule(readFileSync(file, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    new Function("require", "exports", js)((name: string) => mocks[name] || new Proxy({}, { get: () => { throw new Error(`Unexpected provider/refund dependency: ${name}`); } }), output);
    return output as any;
  }
  const models = load("models/video-task.ts", { "@/models/db": db, "@/types/video-task": types });
  const chain = load("services/agnes-seed-fast-chain.ts", { "@/models/video-task": models, "@/types/video-task": types, "@/services/agnes-video": provider, "@/services/agnes-backpressure": { isAgnesQueueState: () => false } });
  return { run: () => chain.ensureSeedFastTaskExecutionPath({ task: { ...row }, reason: "review_test", graceMs: 15000 }), updates: () => updates };
}

test("uncharged orphan terminates once without a provider call or refund", async () => {
  const h = harness();
  expect(await h.run()).toMatchObject({ status: "failed", credits_used: 0, refund_status: "not_required" });
  await h.run();
  expect(h.updates()).toBe(1);
});

test("a reservation completed during cleanup is not cancelled or resubmitted", async () => {
  const h = harness(true);
  expect(await h.run()).toMatchObject({ status: "processing", credits_used: 15 });
  expect(h.updates()).toBe(0);
});
