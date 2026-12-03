import { expect, test } from "@playwright/test";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getVideoTrialPolicy } from "../../lib/trial-video-policy";
import { VIDEO_MODELS } from "../../lib/video-model-config";

// Load the actual route/finalizer with isolated persistence and provider adapters.
// No production authentication, database or provider module can be loaded here.
function harness(country = "US", paid = false, fail = false, agnes = false, agnesFailure?: "limited" | "unknown") {
  class AgnesError extends Error {
    constructor(public status: number, public outcomeUnknown = false) { super("fixture provider failure"); }
  }
  let balance = paid ? 1000 : 30;
  const tasks = new Map<string, any>();
  const providerCalls: any[] = [];
  const refunds = new Map<string, any>();
  const cachedRule = { credits_consumed: 40 };
  const update = async (id: string, changes: any) => { const t = { ...tasks.get(id), ...changes }; tasks.set(id, t); return t; };
  const mocks: Record<string, any> = {
    "next/server": { NextResponse },
    "@/lib/content-moderation": {
      withContentModeration: (_request: unknown, _kind: unknown, _provider: unknown, handler: Function) => handler(_request),
    },
    "@/lib/moderation-context": { moderatedTaskId: () => undefined },
    "@/lib/regional-delay": { applyGenerationWait: async () => 0 },
    "@/lib/trial-video-policy": { getVideoTrialPolicy },
    "@/services/user": { getUserUuid: async () => "qa" },
    "@/models/user": { findUserByUuid: async () => ({ country_code: country }) },
    "@/lib/hash": { getUuid: () => `task-${tasks.size}` },
    "@/lib/time": { getOneYearLaterTimestr: () => "2099-01-01" },
    "@/lib/image-generation-common": { ensurePublicUrls: async (v: any) => v },
    "@/services/credit": {
      CreditsTransType: { Refund: "refund" },
      getUserCredits: async () => ({ left_credits: balance, is_recharged: paid }),
      reserveGenerationCredits: async ({ credits }: any) => { balance -= credits; return true; },
      increaseCredits: async (r: any) => { if (!refunds.has(r.order_no)) { refunds.set(r.order_no,r); balance += r.credits; } },
    },
    "@/models/credit": { findCreditByOrderNo: async (id: string) => refunds.get(id) },
    "@/models/video-task": {
      getUserRecentProcessingVideoTasksCount: async () => 0,
      insertVideoTask: async (t: any) => { tasks.set(t.id,t); return t; },
      findVideoTaskById: async (id: string) => tasks.get(id),
      updateVideoTask: update,
      updateVideoTaskStatus: (id: string, status: string, changes: any) => update(id,{ ...changes,status }),
      updateVideoTaskIfStatus: async (id: string, status: string, changes: any) => tasks.get(id)?.status === status ? update(id,changes) : null,
      appendVideoProviderAttemptEvent: async () => true,
    },
    "@/services/video-trial-reservation": { reserveVideoTrial: async (id: string, _user: string, policy: any) => {
      if ([...tasks.values()].some(t => t.id !== id && t.credits_used > 0 && t.status === "processing")) return "trial_video_in_progress";
      balance -= policy.credits; await update(id,{ credits_used: policy.credits }); return "reserved";
    } },
    "@/services/kie-video": {
      isKieSeedanceModel: (m: string) => m.startsWith("bytedance/"), normalizeVeoDuration: () => 8,
      kieVideoService: { startVideoGeneration: async (v: any) => { providerCalls.push(v); if (fail) throw new Error("KIE_VIDEO_START_400"); return { taskId: "provider-id", family: "kie_veo31" }; } },
    },
    "@/lib/video-prompt-validation": { validateKieVideoPrompt: (p: string) => ({ valid: true, value: p }) },
    "@/lib/credit-billing-context": { normalizeBillingContext: () => "default" },
    "@/lib/video-model-config": { SEED_FAST_VIDEO_MODEL_ID: "seed-fast-video-1-0", findVideoModelById: (id: string) => VIDEO_MODELS.find(m => m.id === id) },
    "@/services/agnes-video": {
      AGNES_VIDEO_MODEL: "agnes-video-2.5-flash", AGNES_VIDEO_PROVIDER: "agnes", AGNES_VIDEO_API_FAMILY: "agnes_video",
      AgnesVideoRequestError: AgnesError,
      createAgnesVideo: async (v: any) => { providerCalls.push(v); await v.beforeSubmit?.("secondary"); if (agnesFailure) throw new AgnesError(agnesFailure === "limited" ? 429 : 502, agnesFailure === "unknown"); return { taskId: "agnes-id", state: "processing" }; },
    },
    "@/services/agnes-video-request-scheduler": { requireAgnesSubmissionSlot: async () => {} },
    "@/services/agnes-video-task": { recordAgnesTaskCreated: async ({ task }: any) => update(task.id, { external_task_id: "agnes-id" }) },
    "@/services/agnes-seed-fast-chain": { ensureSeedFastTaskExecutionPath: async ({ task }: any) => task },
    "@/services/video-credit-rule": { getVideoCreditRule: async () => cachedRule },
    "@/services/kie-veo-webhook-signing": { buildSignedKieVeoWebhookUrl: () => "https://example.com/callback" },
    "@/services/kie-veo-failure-classifier": { classifyKieVeoFailure: () => "invalid_request", isTransientKieVeoFailureClass: () => false },
    "@/services/video-fallback-observability": { sanitizeProviderText: String },
  };
  mocks["@/services/agnes-video-queue"] = {
    canQueueAgnesError: (e: any) => e instanceof AgnesError && e.status === 429 && !e.outcomeUnknown,
    enqueueAgnesTask: (task: any) => update(task.id, { provider_last_state: "agnes_waiting" }),
  };
  const local = new Set(["@/services/task-queue", "@/types/video-task", "@/services/video-task-finalizer"]);
  function load(file: string): any {
    const exports = {};
    const source = ts.transpileModule(readFileSync(resolve(file),'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
    new Function("require", "exports", source)((name: string) => {
      if (mocks[name]) return mocks[name];
      if (local.has(name)) return mocks[name] = load(name.replace("@/", "") + ".ts");
      // Unused adapters are inert; any accidental call fails instead of using a real service.
      return {};
    }, exports);
    return exports;
  }
  const route = load(agnes ? "app/api/agnes-video/generate/route.ts" : "app/api/generate-video/route.ts");
  // Match the browser payload: Veo always sends true; its provider adapter ignores this Seedance-only option.
  const submit = (overrides = {}) => route.POST(new NextRequest("http://localhost/api/generate-video", { method: "POST", body: JSON.stringify({ modelId: agnes ? "seed-fast-video-1-0" : "veo-3-1-lite", prompt: "Ocean at sunrise", resolution: "720p", duration: "8s", aspectRatio: "16:9", generateAudio: !agnes, ...overrides }) }));
  return { submit, tasks, providerCalls, refunds, cachedRule, balance: () => balance };
}

test("free users cannot submit Veo Lite and use Seed Fast instead", async () => {
  const veo = harness("US");
  expect((await veo.submit()).status).toBe(403);
  expect(veo.providerCalls).toHaveLength(0);

  const seedFast = harness("US", false, false, true);
  expect((await seedFast.submit()).status).toBe(200);
  expect(seedFast.providerCalls).toHaveLength(1);
  expect(seedFast.providerCalls[0]).toMatchObject({ resolution: "720p", durationSeconds: 8 });
  expect(seedFast.balance()).toBe(15);
  expect(seedFast.tasks.get("task-0").credits_used).toBe(15);
});

test("all formerly Veo trial countries reject free Veo and allow Seed Fast", async () => {
  for (const country of ["JP", "IT", "TR", "TH", "AR", "KR", "MT", "ES", "NZ", "OM", "MX", "AD", "AT", "BE", "HR", "CY", "GR", "HK", "IE", "IL", "LI", "LU", "MO", "PT", "PR", "SM", "SI", "CH", "TW"]) {
    const veo = harness(country);
    expect((await veo.submit()).status).toBe(403);
    expect(veo.providerCalls).toHaveLength(0);
    const agnes = harness(country, false, false, true);
    expect((await agnes.submit()).status).toBe(200);
    expect(agnes.providerCalls).toHaveLength(1);
    expect(agnes.balance()).toBe(15);
  }
});

test("country spoofing and non-trial settings are rejected before a provider call", async () => {
  const h = harness("PK"); expect((await h.submit({ country_code: "US" })).status).toBe(403); expect(h.providerCalls).toHaveLength(0);
  const us = harness(); expect((await us.submit({ resolution: "1080p" })).status).toBe(403); expect(us.providerCalls).toHaveLength(0);
});

test("eligible free countries use Agnes Seed Fast at 15 credits", async () => {
  const pk = harness("PK", false, false, true);
  expect((await pk.submit()).status).toBe(200);
  expect(pk.providerCalls).toHaveLength(1);
  expect(pk.providerCalls[0]).toMatchObject({ resolution: "720p", durationSeconds: 8 });
  expect(pk.balance()).toBe(15);
  expect(pk.tasks.get("task-0").credits_used).toBe(15);
  expect(pk.cachedRule.credits_consumed).toBe(40);
  const us = harness("US", false, false, true);
  expect((await us.submit()).status).toBe(200);
  expect(us.providerCalls).toHaveLength(1);
  const pkAudio = harness("PK", false, false, true);
  expect((await pkAudio.submit({ generateAudio: true })).status).toBe(403);
  expect(pkAudio.providerCalls).toHaveLength(0);
});

test("paid users pay the regular rate and retain model settings", async () => {
  const h = harness("US",true); expect((await h.submit({ resolution: "1080p" })).status).toBe(200); expect(h.balance()).toBe(960);
});

for (const country of ["US", "DE", "NL"]) {
  test(`${country} free credits cannot submit any Veo tier`, async () => {
    for (const modelId of ["veo-3-1-lite", "veo-3-1-fast", "veo-3-1-quality"]) {
      const h = harness(country);
      expect((await h.submit({ modelId })).status).toBe(403);
      expect(h.providerCalls).toHaveLength(0);
      expect(h.balance()).toBe(30);
    }
  });
}

test("paid users can still generate with Fast", async () => {
  const h = harness("US", true);
  expect((await h.submit({ modelId: "veo-3-1-fast" })).status).toBe(200);
  expect(h.providerCalls[0].model).toBe("veo3_fast");
});


for (const failure of ["unknown"] as const) {
  test(`Agnes ${failure} stops without KIE and refunds the exact debit once`, async () => {
    const h = harness("PK", false, false, true, failure);
    expect((await h.submit()).status).toBe(502);
    expect(h.providerCalls).toHaveLength(1);
    expect(h.balance()).toBe(30);
    expect(h.refunds.size).toBe(1);
    expect([...h.refunds.values()][0].credits).toBe(15);
    expect(h.tasks.get("task-0")).toMatchObject({ refund_status: "succeeded", request_params: { agnesAccountId: "secondary" } });
  });
}

test("Agnes ownership persists and duplicate trial submission does not call the provider again", async () => {
  const h = harness("PK", false, false, true);
  expect((await h.submit()).status).toBe(200);
  expect(h.tasks.get("task-0").request_params.agnesAccountId).toBe("secondary");
  expect((await h.submit()).status).toBe(429);
  expect(h.providerCalls).toHaveLength(1);
  expect(h.balance()).toBe(15);
});


test("Agnes 429 queues the existing reservation without refund or another debit", async () => {
  const h = harness("PK", false, false, true, "limited");
  expect((await h.submit()).status).toBe(200);
  expect(h.tasks.get("task-0").provider_last_state).toBe("agnes_waiting");
  expect(h.refunds.size).toBe(0);
  expect(h.balance()).toBe(15);
  expect((await h.submit()).status).toBe(429);
  expect(h.providerCalls).toHaveLength(1);
});
