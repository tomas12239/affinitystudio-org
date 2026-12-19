import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  evaluateWhopProjectScope,
  verifyWhopWebhookSignature,
} from "../lib/payment/whop-signature.ts";

const ROOT = process.cwd();

async function signStandardWebhook(secret, id, ts, body) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, enc.encode(`${id}.${ts}.${body}`)),
  );
  let bin = "";
  for (const b of sig) bin += String.fromCharCode(b);
  return `v1,${btoa(bin)}`;
}

test("Whop Standard Webhooks ws_ UTF-8 HMAC-SHA256 verification accepts valid and rejects tampered", async () => {
  const secret = "ws_test_affinitystudio_secret_utf8_exact";
  const id = "msg_test_12345";
  const nowSec = Math.floor(Date.now() / 1000);
  const ts = String(nowSec);
  const rawBody = JSON.stringify({
    id: "evt_1",
    type: "payment.succeeded",
    data: { id: "pay_1", metadata: { project: "affinitystudio-org", site: "affinitystudio.org" } },
  });
  const sig = await signStandardWebhook(secret, id, ts, rawBody);

  const parsed = await verifyWhopWebhookSignature(
    rawBody,
    { webhookId: id, webhookTimestamp: ts, webhookSignature: sig },
    secret,
    nowSec * 1000,
  );
  assert.equal(parsed.type, "payment.succeeded");

  await assert.rejects(
    () =>
      verifyWhopWebhookSignature(
        rawBody,
        { webhookId: id, webhookTimestamp: ts, webhookSignature: "v1,bad_signature" },
        secret,
        nowSec * 1000,
      ),
    /Invalid Whop webhook signature/,
  );

  await assert.rejects(
    () =>
      verifyWhopWebhookSignature(
        rawBody,
        { webhookId: id, webhookTimestamp: String(nowSec - 600), webhookSignature: sig },
        secret,
        nowSec * 1000,
      ),
    /300s tolerance window/,
  );
});

test("Whop project scope isolates sibling sites and accepts affinitystudio-org", () => {
  assert.deepEqual(
    evaluateWhopProjectScope(
      { project: "affinitystudio-org", site: "affinitystudio.org" },
      "affinitystudio-org",
      "affinitystudio.org",
    ),
    { allowed: true },
  );
  const rejected = evaluateWhopProjectScope(
    { project: "photocraft-page", site: "photocraft.page" },
    "affinitystudio-org",
    "affinitystudio.org",
  );
  assert.equal(rejected.allowed, false);
});

test("Whop catalog has all 10 AffinityStudio SKUs under dedicated store biz_la4R0JFdu0pSxo", () => {
  const catalog = JSON.parse(
    fs.readFileSync(path.join(ROOT, "data/whop-product-catalog.json"), "utf8"),
  );
  assert.equal(catalog.accountId, "biz_la4R0JFdu0pSxo");
  assert.equal(catalog.products.length, 10);
  const ids = new Set(catalog.products.map((p) => p.businessProductId));
  for (const required of [
    "starter_monthly",
    "pro_monthly",
    "business_monthly",
    "starter_yearly",
    "pro_yearly",
    "business_yearly",
    "starter_pack",
    "growth_pack",
    "professional_pack",
    "business_pack",
  ]) {
    assert.ok(ids.has(required), `Missing SKU ${required}`);
  }
});

test("Image routing removes keyless Siray and dead Runware and routes primary to GRSAI", () => {
  const src = fs.readFileSync(
    path.join(ROOT, "lib/image-generation-routing.ts"),
    "utf8",
  );
  const policyBlock = src.slice(src.indexOf("export const IMAGE_ROUTE_POLICY"), src.indexOf("export function shouldUseComplexFreeTextModel"));
  assert.ok(!policyBlock.includes('"siray"'), "Siray must not be in IMAGE_ROUTE_POLICY");
  assert.ok(!policyBlock.includes('"runware"'), "Runware must not be in IMAGE_ROUTE_POLICY");
  assert.ok(policyBlock.includes('provider: "grsai"'), "GRSAI must be primary provider");
});

test("Insufficient credits check runs before applyGenerationWait in /api/generate-image", () => {
  const src = fs.readFileSync(
    path.join(ROOT, "app/api/generate-image/route.ts"),
    "utf8",
  );
  const idx402 = src.indexOf("credits.left_credits < CreditsAmount.GenerateCost");
  const idxWait = src.indexOf("await applyGenerationWait(");
  assert.ok(idx402 > 0 && idxWait > 0);
  assert.ok(idx402 < idxWait, "402 insufficient_credits must happen BEFORE applyGenerationWait");
});

test("Clarity zvd0qbv7jb and Whop enabled in wrangler.jsonc & .env.production with zero localhost", () => {
  const wrangler = fs.readFileSync(path.join(ROOT, "wrangler.jsonc"), "utf8");
  const envProd = fs.readFileSync(path.join(ROOT, ".env.production"), "utf8");
  assert.ok(wrangler.includes('"NEXT_PUBLIC_CLARITY_PROJECT_ID": "zvd0qbv7jb"'));
  assert.ok(wrangler.includes('"NEXT_PUBLIC_WHOP_ENABLED": "true"'));
  assert.ok(wrangler.includes('"WHOP_COMPANY_ID": "biz_la4R0JFdu0pSxo"'));
  assert.ok(wrangler.includes('"ANYWAY_CHECKOUT_ENABLED": "false"'));
  assert.ok(!/(localhost|127\.0\.0\.1|ngrok)/i.test(envProd), ".env.production must not contain localhost/ngrok");
});
