import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { getPaymentProduct } from "../../lib/payment/catalog.ts";
const src = ts.transpileModule(
  readFileSync(
    new URL("../../app/api/checkout/route.ts", import.meta.url),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  },
).outputText;
function harness({ lost = false, subscribed = false } = {}) {
  const orders = [],
    sessions = new Map();
  let next = 0,
    created = 0,
    lose = lost,
    locked = false;
  const stripe = {
    checkout: {
      sessions: {
        retrieve: async (id) => [...sessions.values()].find((s) => s.id === id),
        create: async (options, { idempotencyKey }) => {
          let s = sessions.get(idempotencyKey);
          if (!s) {
            s = {
              id: `cs_${++created}`,
              url: "https://checkout.stripe.com/test",
              status: "open",
              payment_status: "unpaid",
              metadata: options.metadata,
            };
            sessions.set(idempotencyKey, s);
          }
          if (lose) {
            lose = false;
            throw Error("lost response");
          }
          return s;
        },
      },
    },
  };
  const db = {
    from() {
      let patch,
        filters = [];
      const q = {
        select: () => q,
        eq: (k, v) => {
          filters.push((o) => o[k] === v);
          return q;
        },
        in: (k, v) => {
          filters.push((o) => v.includes(o[k]));
          return q;
        },
        order: () => q,
        update: (p) => {
          patch = p;
          return q;
        },
        then(resolve) {
          const rows = orders.filter((o) => filters.every((f) => f(o)));
          if (patch) rows.forEach((o) => Object.assign(o, patch));
          return Promise.resolve({ data: rows, error: null }).then(resolve);
        },
      };
      return q;
    },
  };
  const exports = {};
  vm.runInNewContext(src, {
    exports,
    Date,
    Request,
    Response,
    URL,
    console: { log() {}, error() {} },
    process: {
      env: {
        STRIPE_PRIVATE_KEY: "sk_test_mock",
        NEXT_PUBLIC_BASE_URL: "https://phototea.test",
      },
    },
    require(name) {
      if (name === "@/lib/checkout-analytics") return { sanitizeCheckoutAnalyticsContext: () => ({source:"annual_offer"}) };
      if (name === "@/services/billing/annual-store")
        return {
          billingDb: () => db,
          withBillingLock: async (key, fn) => {
            assert.equal(key, "user:u");
            if (locked) throw Error("busy");
            locked = true;
            try {
              return await fn();
            } finally {
              locked = false;
            }
          },
        };
      if (name === "@/services/billing/annual-change")
        return { annualStorageReady: () => true, annualEnabled: () => true };
      if (name === "@/services/billing/annual-existing-actions")
        return {
          assertNoStripeSubscription: async () => {
            if (subscribed) throw Error("existing subscription");
          },
        };
      if (name === "@/models/db") return { getTableName: (n) => n };
      if (name === "@/services/user")
        return {
          getUserUuid: async () => "u",
          getUserEmail: async () => "u@example.test",
        };
      if (name === "@/models/user")
        return { findUserByUuid: async () => ({ email: "u@example.test" }) };
      if (name === "@/models/order")
        return {
          insertOrder: async (o) => orders.push(structuredClone(o)),
          updateOrderSession: async (n, id, detail) =>
            Object.assign(
              orders.find((o) => o.order_no === n),
              { stripe_session_id: id, order_detail: detail },
            ),
        };
      if (name === "@/services/order")
        return { handleOrderSession: async () => {} };
      if (name === "@/lib/resp")
        return {
          respData: (data) => Response.json({ code: 0, data }),
          respErr: (message) => Response.json({ code: -1, message }),
        };
      if (name === "@/lib/hash") return { getSnowId: () => `order_${++next}` };
      if (name === "@/lib/payment/catalog") return { getPaymentProduct };
      if (name === "@/lib/payment/checkout-attempt")
        return {
          normalizeCheckoutAttemptId: (x) => x,
          createCheckoutAttemptDetail: (id, d) =>
            JSON.stringify({ checkout_attempt_id: id, ...d }),
        };
      if (name === "@/lib/payment/checkout-localization")
        return {
          resolveCheckoutCountry: () => ({ country: null, source: "default" }),
          stripeAdaptivePricing: () => ({}),
        };
      if (name === "@/lib/first-touch-attribution")
        return { resolveOrderUtmAttribution: () => ({}) };
      if (name === "stripe")
        return class {
          static createFetchHttpClient() {}
          constructor() {
            return stripe;
          }
        };
      throw Error(name);
    },
  });
  return {
    orders,
    sessions,
    counts: () => created,
    run: async (product = "starter_yearly", origin = "https://phototea.test") =>
      (
        await exports.POST(
          new Request("https://phototea.test/api/checkout", {
            method: "POST",
            headers: { origin },
            body: JSON.stringify({
              product_id: product,
              checkout_attempt_id: `attempt_${Math.random()}`,
            }),
          }),
        )
      ).json(),
  };
}
test("repeat checkout across different attempt IDs reuses one annual subscription session", async () => {
  const h = harness();
  const a = await h.run(),
    b = await h.run();
  assert.equal(a.code, 0);
  assert.equal(b.data.session_id, a.data.session_id);
  assert.equal(h.counts(), 1);
  assert.equal(h.orders.length, 1);
  assert.equal(JSON.parse(h.orders[0].order_detail).analytics_context.source, "annual_offer");
  assert.equal(
    [...h.sessions.values()][0].metadata.billing_policy,
    "immediate_annual_v1",
  );
});
test("lost Checkout response resumes saved options with stable idempotency key", async () => {
  const h = harness({ lost: true });
  assert.equal((await h.run()).code, -1);
  assert.equal((await h.run()).code, 0);
  assert.equal(h.counts(), 1);
  assert.equal(h.orders.length, 1);
});
test("an existing subscription does not block another explicit purchase", async () => {
  const h = harness({ subscribed: true });
  assert.equal((await h.run()).code, 0);
  assert.equal(h.counts(), 1);
  assert.equal(h.orders.length, 1);
});
test("different plan cannot create another subscription while checkout is open", async () => {
  const h = harness();
  await h.run();
  assert.equal((await h.run("pro_yearly")).code, -1);
  assert.equal(h.counts(), 1);
});
test("concurrent subscription checkouts serialize and cross-origin requests cannot charge", async () => {
  const h = harness();
  const results = await Promise.all([h.run(), h.run()]);
  assert.equal(results.filter((r) => r.code === 0).length, 1);
  assert.equal(h.counts(), 1);
  assert.equal((await h.run("starter_yearly", "https://other.test")).code, -1);
});
