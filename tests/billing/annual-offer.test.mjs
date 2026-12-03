import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { isAnnualPreviewOrder } from "../../lib/billing/annual-offer-policy.ts";
const fixture = () => ({
  status: "paid",
  product_id: "starter_monthly",
  interval: "month",
  amount: 2990,
  credits: 1100,
  sub_id: "manual_test_fixture",
  payment_provider: "stripe",
  expired_at: new Date(Date.now() + 86400000).toISOString(),
  order_detail: JSON.stringify({
    is_test: true,
    manual_grant: true,
    no_stripe_subscription: true,
  }),
});
const source = ts.transpileModule(
  readFileSync(
    new URL(
      "../../app/api/subscription/annual/offer/route.ts",
      import.meta.url,
    ),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
function harness({
  user = "owner",
  order = fixture(),
  enabled = false,
  pending = null,
} = {}) {
  const calls = [];
  const exports = {};
  vm.runInNewContext(source, {
    exports,
    Date,
    Response,
    URL,
    console,
    require(name) {
      if (name === "@/services/billing/annual-existing-actions")
        return {
          assertNoStripeSubscription: async () => {
            calls.push(["subscriptionGuard"]);
          },
        };
      if (name === "@/services/user") return { getUserUuid: async () => user };
      if (name === "@/models/order")
        return {
          getOrdersByUserUuid: async (id) => {
            calls.push(["orders", id]);
            return order ? [order] : [];
          },
        };
      if (name === "@/lib/payment/catalog")
        return {
          getPaymentProduct: (id) => ({
            amount: id === "starter_yearly" ? 28680 : 2990,
            credits: 13200,
            currency: "usd",
          }),
        };
      if (name === "@/lib/billing/annual-offer-policy")
        return { isAnnualPreviewOrder };
      if (name === "@/services/billing/annual-change")
        return {
          annualEnabled: () => enabled,
          annualStorageReady: () => enabled,
          getAnnualState: async () => ({ change: pending }),
          previewAnnual: async () => {
            calls.push(["liveQuote"]);
            return { state: "quoted" };
          },
        };
      throw Error(name);
    },
  });
  return {
    calls,
    run: (origin = "https://phototea.test") =>
      exports.POST(
        new Request("https://phototea.test/api/subscription/annual/offer", {
          method: "POST",
          headers: { origin },
          body: JSON.stringify({ user: "other", test: true }),
        }),
      ),
  };
}
test("only a server-marked active test order enables preview with payment off", async () => {
  const h = harness();
  const b = await (await h.run()).json();
  assert.equal(b.offer.mode, "preview");
  assert.equal(b.offer.quote.id, "preview-only");
  assert.deepEqual(h.calls, [["orders", "owner"]]);
});
test("normal monthly order does not bypass the payment feature gate", async () => {
  const h = harness({
    order: { ...fixture(), order_detail: "{}", sub_id: "sub_real" },
  });
  assert.equal((await (await h.run()).json()).offer, null);
});
test("manual record requires all trusted markers, correct plan and valid expiry", () => {
  for (const change of [
    { order_detail: "null" },
    { order_detail: "{}" },
    { sub_id: "sub_real" },
    { amount: 1 },
    { credits: 1 },
    { interval: "year" },
    { expired_at: "2000-01-01" },
    { status: "created" },
  ])
    assert.equal(isAnnualPreviewOrder({ ...fixture(), ...change }), false);
});
test("offer authenticates and enforces same origin before reading records", async () => {
  const h = harness({ user: null });
  assert.equal((await h.run()).status, 401);
  assert.equal(h.calls.length, 0);
  const x = harness();
  assert.equal((await x.run("https://other.test")).status, 403);
  assert.equal(x.calls.length, 0);
});
test("live offers use existing server qualification and pending state", async () => {
  const h = harness({
    enabled: true,
    order: { ...fixture(), order_detail: "{}", sub_id: "sub_real" },
  });
  assert.equal((await (await h.run()).json()).offer.mode, "live");
  assert.ok(h.calls.some((c) => c[0] === "liveQuote"));
  const x = harness({
    enabled: true,
    order: { ...fixture(), order_detail: "{}", sub_id: "sub_real" },
    pending: { state: "scheduled" },
  });
  assert.equal((await (await x.run()).json()).offer.quote.state, "scheduled");
  assert.ok(!x.calls.some((c) => c[0] === "liveQuote"));
});
test("free users have no upgrade offer", async () => {
  assert.equal(
    (await (await harness({ order: null }).run()).json()).offer,
    null,
  );
});

test("paid credit-pack user receives purchase offer without monthly savings", async () => {
  const h = harness({
    enabled: true,
    order: { status: "paid", interval: "one-time", product_id: "starter_pack" },
  });
  const b = await (await h.run()).json();
  assert.equal(b.offer.action, "create_checkout");
  assert.equal(b.offer.quote.dueToday, 28680);
  assert.equal(b.offer.quote.savings, 0);
  assert.ok(h.calls.some((c) => c[0] === "subscriptionGuard"));
});
