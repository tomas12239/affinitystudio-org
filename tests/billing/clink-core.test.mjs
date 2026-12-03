import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";

import {
  clinkApiRequest,
  verifyClinkWebhook,
} from "../../lib/payment/clink.ts";
import { resolveClinkProduct } from "../../lib/payment/clink-catalog.ts";

const CLINK_PRODUCTS = [
  "starter_monthly",
  "starter_yearly",
  "pro_monthly",
  "pro_yearly",
  "business_monthly",
  "business_yearly",
  "starter_pack",
  "growth_pack",
  "professional_pack",
  "business_pack",
];

function withEnv(values, run) {
  const previous = Object.fromEntries(
    Object.keys(values).map((key) => [key, process.env[key]]),
  );
  Object.assign(process.env, values);
  return Promise.resolve(run()).finally(() => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

test("Clink production catalog is bundled and resolves every checkout product", () => {
  for (const productKey of CLINK_PRODUCTS) {
    const product = resolveClinkProduct(productKey);
    assert.equal(product.productKey, productKey);
    assert.match(product.productId, /^prd_/);
    assert.match(product.priceId, /^price_/);
    assert.equal(product.currency, "USD");
  }

  assert.throws(() => resolveClinkProduct("unknown_product"), /Unknown Clink product/);
});

test("Clink webhook verification accepts only a current valid SHA256 signature", async () => {
  await withEnv({ CLINK_WEBHOOK_SIGNING_KEY: "whsec_test_clink" }, () => {
    const rawBody = JSON.stringify({ id: "evt_test", type: "order.succeeded" });
    const timestamp = String(Date.now());
    const signature = createHmac("sha256", process.env.CLINK_WEBHOOK_SIGNING_KEY)
      .update(`${timestamp}.${rawBody}`)
      .digest("hex");

    assert.equal(
      verifyClinkWebhook({ rawBody, timestamp, signature, signType: "SHA256" }),
      true,
    );
    assert.equal(
      verifyClinkWebhook({ rawBody: `${rawBody} `, timestamp, signature, signType: "SHA256" }),
      false,
    );
    assert.equal(
      verifyClinkWebhook({
        rawBody,
        timestamp: String(Date.now() - 6 * 60 * 1000),
        signature,
        signType: "SHA256",
      }),
      false,
    );
  });
});

test("Clink client fails closed for unsafe paths before making a request", async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error("must not be called");
  };
  try {
    await withEnv({ CLINK_SECRET_KEY: "sk_test_clink" }, async () => {
      await assert.rejects(
        clinkApiRequest("/checkout/../merchant-secret"),
        /must stay under the configured API base/,
      );
      await assert.rejects(
        clinkApiRequest("//attacker.example/checkout"),
        /must stay under the configured API base/,
      );
    });
    assert.equal(calls, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Clink client sends sandbox checkout requests with server credentials", async () => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, init) => {
    requests.push({ url: String(url), init });
    return Response.json({ code: 200, data: { sessionId: "cs_test", url: "https://pay.test" } });
  };
  try {
    await withEnv(
      { CLINK_ENV: "sandbox", CLINK_SECRET_KEY: "sk_test_clink" },
      async () => {
        const result = await clinkApiRequest("/checkout/session", {
          method: "POST",
          body: { merchantReferenceId: "order_test" },
        });
        assert.equal(result.sessionId, "cs_test");
      },
    );
    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, "https://uat-api.clinkbill.com/api/checkout/session");
    assert.equal(requests[0].init.headers["X-API-Key"], "sk_test_clink");
    assert.deepEqual(JSON.parse(requests[0].init.body), {
      merchantReferenceId: "order_test",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
