import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const readSource = (path) =>
  readFile(new URL(`../${path}`, import.meta.url), "utf8");

test("browser model clients report only actionable failures", async () => {
  const background = await readSource("lib/browser-background-remover.ts");
  const cleanup = await readSource("lib/browser-image-cleanup.ts");

  for (const source of [background, cleanup]) {
    assert.match(source, /eventType: "attempt_failed"/);
    assert.match(source, /eventType: "local_exhausted"/);
    assert.doesNotMatch(source, /eventType: "local_succeeded"/);
  }
});

test("diagnostics reach Plausible and a guarded Cloudflare log endpoint", async () => {
  const telemetry = await readSource("lib/browser-processing-telemetry.ts");
  const route = await readSource("app/api/browser-processing-log/route.ts");

  assert.match(telemetry, /trackAnalyticsEvent\("BrowserProcessingDiagnostic"/);
  assert.match(telemetry, /fetch\("\/api\/browser-processing-log"/);
  assert.match(telemetry, /keepalive: true/);
  assert.match(telemetry, /navigator\.sendBeacon/);
  assert.match(telemetry, /model_version/);
  assert.match(telemetry, /duration_bucket/);
  assert.match(route, /\[BrowserProcessingDiagnostic\]/);
  assert.match(route, /MAX_BODY_BYTES = 4_096/);
  assert.match(route, /RATE_LIMIT_PER_MINUTE = 120/);
  assert.match(route, /userAgentFamily/);
  assert.match(route, /\[image-data\]/);
  assert.match(route, /status: 204/);
});
