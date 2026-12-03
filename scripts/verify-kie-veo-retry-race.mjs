import assert from "node:assert/strict";
import fs from "node:fs";

const coordinator = fs.readFileSync("services/kie-veo-retry-coordinator.ts", "utf8");
const generate = fs.readFileSync("app/api/generate-video/route.ts", "utf8");
const webhookPath = fs.existsSync("app/api/kie-video-webhook/route.ts")
  ? "app/api/kie-video-webhook/route.ts"
  : "app/api/kie-webhook/route.ts";
const webhook = fs.readFileSync(webhookPath, "utf8");

assert.match(coordinator, /failedExternalTaskId:\s*string;/);
assert.match(
  coordinator,
  /const failedExternalTaskId = input\.failedExternalTaskId\.trim\(\);/
);
assert.doesNotMatch(
  coordinator,
  /const failedExternalTaskId\s*=\s*\n?\s*(?:current|refreshed)\./
);
assert.match(coordinator, /activeExternalTaskId !== failedExternalTaskId/);
assert.ok(
  coordinator.indexOf("activeExternalTaskId !== failedExternalTaskId") <
    coordinator.indexOf("startVideoGeneration"),
  "stale guard must run before any provider create request"
);

for (const [name, source] of [["generate", generate], ["webhook", webhook]]) {
  let cursor = 0;
  let count = 0;
  while ((cursor = source.indexOf("submitKieVeoRetryUntilAccepted({", cursor)) >= 0) {
    const end = source.indexOf("});", cursor);
    assert.notEqual(end, -1, `${name} retry call is incomplete`);
    const call = source.slice(cursor, end);
    assert.match(call, /failedExternalTaskId\s*:/, `${name} retry call lost failed identity`);
    count += 1;
    cursor = end + 3;
  }
  assert.ok(count > 0, `${name} must contain a retry call`);
}

assert.match(
  webhook,
  /failedExternalTaskId:\s*(?:taskId|externalTaskId),/,
  "webhook must pass the callback task id"
);
assert.match(
  generate,
  /tryStartKieGrokFallback\(\{[\s\S]*?failedExternalTaskId:\s*input\.failedExternalTaskId,/,
  "generate route must preserve the exact failed task id when claiming fallback"
);
const fallbackCallStart = generate.indexOf("tryStartKieGrokFallback({");
const fallbackCallEnd = generate.indexOf("});", fallbackCallStart);
assert.notEqual(fallbackCallStart, -1, "generate route must contain a fallback call");
assert.notEqual(fallbackCallEnd, -1, "generate fallback call is incomplete");
assert.doesNotMatch(
  generate.slice(fallbackCallStart, fallbackCallEnd),
  /failedExternalTaskId:\s*\n?\s*task\.(?:active_external_task_id|kie_task_id)/,
  "fallback claim must not recompute failed identity from refreshed task state"
);
assert.match(
  coordinator,
  /const latestFailure = providerFailure\(error\);/,
  "each retry submission failure must be classified from the latest provider error"
);
assert.match(
  coordinator,
  /if \(!isTransientKieVeoFailure\(latestFailure\.code, latestFailure\.message\)\)\s*\{\s*throw lastError;/,
  "a deterministic retry failure must stop the Veo retry chain immediately"
);
for (const [name, source] of [["generate", generate], ["webhook", webhook]]) {
  assert.match(
    source,
    /getKieVeoRetryFailure\(error\)/,
    `${name} must route the latest retry failure class instead of the original failure`
  );
}

console.log("KIE Veo retry race contract: passed");
