import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { randomUUID, webcrypto } from "node:crypto";
import vm from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const ts = require("typescript");
function load(relative, globals = {}, mocks = {}) {
  const source = readFileSync(resolve(root, relative), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: name => name in mocks ? mocks[name] : require(name), console, TextEncoder, Blob, ...globals });
  return exports;
}

test("mobile 4x rejects excessive memory and all mobile queues run one job", () => {
  const up = load("lib/browser-image-upscaler.ts");
  assert.equal(up.getBrowserUpscaleInputPixelLimit(4, true), 1_000_000);
  assert.equal(up.isBrowserUpscaleInputTooLarge(1000, 1000, 4, true), false);
  assert.equal(up.isBrowserUpscaleInputTooLarge(1001, 1000, 4, true), true);
  assert.equal(up.getBrowserUpscaleInputPixelLimit(4, false), 2_250_000);
  assert.equal(up.getBrowserUpscaleInputPixelLimit(2, true), 9_000_000);
  assert.equal(up.getBrowserUpscaleConcurrency(2, true, [{width: 100, height: 100}]), 1);
  assert.equal(up.getBrowserUpscaleConcurrency(4, true, [{width: 100, height: 100}]), 1);
  assert.equal(up.getBrowserUpscaleConcurrency(2, false, [{width: 100, height: 100}]), 2);
  assert.equal(up.getBrowserUpscaleConcurrency(4, false, [{width: 1100, height: 1000}]), 1);
});

test("anonymous telemetry preserves operation/request identity and removes sensitive error content", async () => {
  const blobs = [];
  const telemetry = load("lib/browser-tool-telemetry.ts", {
    window: {}, crypto: webcrypto, navigator: { sendBeacon: (url, body) => { assert.equal(url, "/api/browser-image-tools/events"); blobs.push(body); return true; }, hardwareConcurrency: 4 },
    matchMedia: () => ({ matches: true }), location: { pathname: "/__browser_tools_test" }, document: { documentElement: { lang: "en" } },
    sessionStorage: { getItem: () => null, setItem() {} }, fetch: () => { throw new Error("Beacon succeeded; fetch should not run"); },
  });
  const requestId = randomUUID();
  for (const operation of ["upscale", "background", "watermark"]) {
    telemetry.recordBrowserToolEvent({ requestId, operation, eventType: "processing_failed", error: "failed test@example.com https://secret.example/a data:image/png;base64,AAAA" });
  }
  const payloads = await Promise.all(blobs.map(async b => JSON.parse(await b.text())));
  assert.equal(payloads.length, 3);
  assert.deepEqual(payloads.map(p => p.operation), ["upscale", "background", "watermark"]);
  assert.equal(new Set(payloads.map(p => p.anonymous_id)).size, 1);
  assert.equal(new Set(payloads.map(p => p.event_id)).size, 3);
  for (const p of payloads) {
    assert.equal(p.request_id, requestId);
    assert.equal(p.status, "failed");
    assert.equal(p.capabilities.mobile_viewport, true);
    assert.doesNotMatch(p.error_message, /test@example|secret\.example|base64/);
    assert.ok(!("image" in p) && !("mask" in p) && !("filename" in p));
  }
});

test("telemetry storage/delivery failure cannot interrupt processing", () => {
  const telemetry = load("lib/browser-tool-telemetry.ts", {
    window: {}, crypto: webcrypto, sessionStorage: { getItem() { throw new Error("storage blocked"); } },
    navigator: { sendBeacon() { throw new Error("delivery blocked"); } },
    matchMedia: () => ({ matches: false }), location: { pathname: "/" }, document: { documentElement: { lang: "en" } },
  });
  assert.doesNotThrow(() => telemetry.recordBrowserToolEvent({ requestId: randomUUID(), operation: "background", eventType: "processing_started" }));
});

function endpoint() {
  const { NextRequest, NextResponse } = require("next/server");
  const inserted = []; let dbError = null;
  const route = load("app/api/browser-image-tools/events/route.ts", {}, {
    "next/server": { NextRequest, NextResponse },
    "@/lib/browser-image-tools-server": {
      getUserUuid: async () => "",
      getTableName: name => "test_" + name,
      getSupabaseClient: () => ({ from: table => ({ insert: async row => { inserted.push({table, row}); return {error: dbError}; } }) }),
    },
  });
  const event = (operation = "upscale") => ({event_id: randomUUID(), request_id: randomUUID(), anonymous_id: randomUUID(), operation, event_type: "processing_started", status: "processing", duration_ms: 0, capabilities: {worker: true, wasm: true}, page_path: "/__browser_tools_test"});
  const post = (body, headers = {}) => route.POST(new NextRequest("https://test.example/api/browser-image-tools/events", {method: "POST", headers: {"content-type": "application/json", origin: "https://test.example", ...headers}, body: JSON.stringify(body)}));
  return { event, post, inserted, setError: value => { dbError = value; } };
}

test("all three anonymous tools use one table with operation and lifecycle identity", async () => {
  const api = endpoint();
  for (const op of ["upscale", "background", "watermark"]) {
    const started = api.event(op);
    assert.equal((await api.post(started)).status, 204);
    const completed = {...started, event_id: randomUUID(), event_type: "processing_completed", status: "completed", output_width: 100, output_height: 100, output_bytes: 1000};
    assert.equal((await api.post(completed)).status, 204);
  }
  assert.equal(api.inserted.length, 6);
  assert.ok(api.inserted.every(x => x.table === "test_browser_tool_events" && x.row.user_uuid === null));
  for (let i = 0; i < 6; i += 2) assert.equal(api.inserted[i].row.request_id, api.inserted[i+1].row.request_id);
});

test("event endpoint rejects invalid status/dimensions/origin and oversized bodies", async () => {
  const api = endpoint();
  assert.equal((await api.post({...api.event(), operation: "unknown"})).status, 400);
  assert.equal((await api.post({...api.event(), status: "completed"})).status, 400);
  assert.equal((await api.post({...api.event(), input_width: 16001})).status, 400);
  assert.equal((await api.post({...api.event(), event_type: "processing_completed", status: "completed"})).status, 400);
  assert.equal((await api.post(api.event(), {origin: "https://other.example"})).status, 403);
  assert.equal((await api.post({...api.event(), padding: "x".repeat(5000)})).status, 413);
  assert.equal(api.inserted.length, 0);
});

test("duplicate delivery succeeds; database failures are observable", async () => {
  const api = endpoint();
  api.setError({code: "23505"}); assert.equal((await api.post(api.event())).status, 204);
  api.setError({code: "PGRST205", message: "table missing"}); assert.equal((await api.post(api.event())).status, 503);
});

test("per-process endpoint throttles repeated requests", async () => {
  const api = endpoint();
  for (let i = 0; i < 120; i++) assert.equal((await api.post(api.event(), {"cf-connecting-ip": "192.0.2.12"})).status, 204);
  assert.equal((await api.post(api.event(), {"cf-connecting-ip": "192.0.2.12"})).status, 429);
});
