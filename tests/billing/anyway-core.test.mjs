import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../../lib/payment/anyway.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const anyway = await import(
  `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`
);

const checkoutRouteSource = readFileSync(
  new URL("../../app/api/anyway/checkout/route.ts", import.meta.url),
  "utf8",
);
const orderModelSource = readFileSync(
  new URL("../../models/order.ts", import.meta.url),
  "utf8",
);
const migrationSource = readFileSync(
  new URL("../../data/migrate_phototea_anyway_payment.sql", import.meta.url),
  "utf8",
);

test("Anyway checkout attempts have a database-backed idempotency key", () => {
  assert.match(checkoutRouteSource, /checkout_attempt_id:\s*checkoutAttemptId/);
  assert.match(orderModelSource, /\.eq\("checkout_attempt_id", checkout_attempt_id\)/);
  assert.match(migrationSource, /ADD COLUMN IF NOT EXISTS checkout_attempt_id varchar\(80\)/i);
  assert.match(
    migrationSource,
    /CREATE UNIQUE INDEX[\s\S]+\(user_uuid, checkout_attempt_id\)/i,
  );
});

test("Anyway checkout URLs preserve the dashboard link and add safe correlation", () => {
  process.env.ANYWAY_PRODUCT_LINKS = JSON.stringify({
    starter_monthly: {
      productId: "PRD_BASIC_MONTHLY",
      paymentLinkUrl: "https://pay.anyway.sh/pay/PL_BASIC_MONTHLY?campaign=pricing",
    },
  });
  const result = anyway.buildAnywayCheckoutUrl({
    localProductId: "starter_monthly",
    orderNo: "123456789",
    userUuid: "user-123",
    checkoutAttemptId: "anyway_attempt_123",
  });
  const url = new URL(result.checkoutUrl);
  assert.equal(result.product.productId, "PRD_BASIC_MONTHLY");
  assert.equal(url.origin, "https://pay.anyway.sh");
  assert.equal(url.pathname, "/pay/PL_BASIC_MONTHLY");
  assert.equal(url.searchParams.get("campaign"), "pricing");
  assert.equal(url.searchParams.get("merchant_reference"), "123456789");
  assert.equal(url.searchParams.get("user_id"), "user-123");
  assert.equal(url.searchParams.get("checkout_attempt_id"), "anyway_attempt_123");
});

test("Anyway checkout rejects non-Anyway payment-link hosts", () => {
  process.env.ANYWAY_PRODUCT_LINKS = JSON.stringify({
    starter_monthly: "https://example.com/pay/PL_BAD",
  });
  assert.throws(
    () => anyway.getAnywayProductConfig("starter_monthly"),
    /payment link is invalid/,
  );
});

test("Anyway checkout accepts dashboard-issued app.anyway.sh links", () => {
  process.env.ANYWAY_PRODUCT_LINKS = JSON.stringify({
    starter_monthly: "https://app.anyway.sh/pay/PL_DASHBOARD_LINK",
  });
  const result = anyway.buildAnywayCheckoutUrl({
    localProductId: "starter_monthly",
    orderNo: "123456790",
    userUuid: "user-456",
  });
  assert.equal(new URL(result.checkoutUrl).origin, "https://app.anyway.sh");
});

test("Anyway webhook verification accepts valid Ed25519 signatures and rejects tampering", async () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  process.env.ANYWAY_WEBHOOK_JWKS = JSON.stringify({
    keys: [{ ...publicKey.export({ format: "jwk" }), use: "sig", alg: "EdDSA", kid: "test" }],
  });
  const webhookId = "evt_anyway_test";
  const timestamp = String(Math.floor(Date.now() / 1000));
  const rawBody = JSON.stringify({ type: "order.paid", data: { order: { orderId: "ORD_TEST" } } });
  const signature = sign(
    null,
    Buffer.from(`${webhookId}.${timestamp}.${rawBody}`, "utf8"),
    privateKey,
  ).toString("base64");

  await anyway.verifyAnywayWebhook({
    rawBody,
    webhookId,
    timestamp,
    signature: `v1a,${signature}`,
  });
  await assert.rejects(
    anyway.verifyAnywayWebhook({
      rawBody: `${rawBody} `,
      webhookId,
      timestamp,
      signature: `v1a,${signature}`,
    }),
    /Invalid Anyway webhook signature/,
  );
});

test("Anyway organization validation rejects cross-account events", () => {
  process.env.ANYWAY_ORG_ID = "ORG_EXPECTED";
  assert.doesNotThrow(() => anyway.assertAnywayOrganization("ORG_EXPECTED"));
  assert.throws(
    () => anyway.assertAnywayOrganization("ORG_OTHER"),
    /organization mismatch/,
  );
  delete process.env.ANYWAY_ORG_ID;
});

test("Anyway subscription lifecycle ignores duplicate and out-of-order events", () => {
  assert.equal(
    anyway.normalizeAnywaySubscriptionEventTime(undefined, "2026-09-29T08:00:00Z"),
    "2026-09-29T08:00:00.000Z",
  );
  assert.equal(
    anyway.normalizeAnywaySubscriptionEventTime(
      "2026-09-29T08:00:00Z",
      "2026-09-29T07:59:59Z",
    ),
    undefined,
  );
  assert.equal(
    anyway.normalizeAnywaySubscriptionEventTime(
      "2026-09-29T08:00:00Z",
      "2026-09-29T08:00:00Z",
    ),
    undefined,
  );
  assert.throws(
    () => anyway.normalizeAnywaySubscriptionEventTime(undefined, "not-a-timestamp"),
    /timestamp is invalid/,
  );
});
