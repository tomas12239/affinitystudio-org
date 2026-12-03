import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { readFileSync } from "node:fs";
const source = ts.transpileModule(
  readFileSync(
    new URL("../../app/api/stripe-notify/route.ts", import.meta.url),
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
function harness(
  type,
  { ready = true, fail = false, signatureValid = true } = {},
) {
  const calls = [];
  const exports = {};
  const event = {
    id: "evt_fixture",
    type,
    livemode: false,
    data: { object: { id: "sub_fixture" } },
  };
  const record = async (name) => {
    calls.push(name);
    if (fail) throw new Error("temporary failure");
  };
  vm.runInNewContext(source, {
    exports,
    Response,
    Date,
    console: { log() {}, error() {} },
    process: {
      env: {
        STRIPE_PRIVATE_KEY: "sk_test_fixture",
        STRIPE_WEBHOOK_SECRET: "whsec_fixture",
      },
    },
    require(name) {
      if (name === "stripe")
        return class {
          static createFetchHttpClient() {
            return {};
          }
          constructor() {
            this.webhooks = {
              constructEventAsync: async () => {
                if (!signatureValid) throw new Error("bad signature");
                return event;
              },
            };
          }
        };
      if (name === "@/services/billing/annual-change")
        return { annualStorageReady: () => ready };
      if (name === "@/services/billing/annual-reconcile")
        return { reconcileAnnualSubscription: () => record("recover") };
      if (name === "@/services/billing/annual-invoice")
        return { fulfillAnnualInvoice: () => record("invoice") };
      if (name === "@/services/order")
        return { handleOrderSession: () => record("checkout") };
      if (name === "@/models/order")
        return { findOrderBySubId: async () => null };
      if (name === "@/lib/payment/stripe-subscription") return {};
      if (name === "@/lib/resp")
        return { respOk: () => Response.json({ ok: true }) };
      throw new Error(name);
    },
  });
  return {
    calls,
    run: () =>
      exports.POST(
        new Request("https://phototea.test/api/stripe-notify", {
          method: "POST",
          headers: { "stripe-signature": "fixture" },
          body: "{}",
        }),
      ),
  };
}
test("first purchases keep using the existing checkout handler", async () => {
  const h = harness("checkout.session.completed");
  assert.equal((await h.run()).status, 200);
  assert.deepEqual(h.calls, ["checkout"]);
});
test("annual invoice and subscription recovery use the same signed webhook endpoint", async () => {
  for (const [type, expected] of [
    ["invoice.paid", "invoice"],
    ["customer.subscription.updated", "recover"],
  ]) {
    const h = harness(type);
    assert.equal((await h.run()).status, 200);
    assert.deepEqual(h.calls, [expected]);
  }
});
test("fulfillment and recovery failure return 500 for Stripe retry", async () => {
  for (const type of ["invoice.paid", "customer.subscription.updated"]) {
    const h = harness(type, { fail: true });
    assert.equal((await h.run()).status, 500);
  }
});
test("storage off does not invoke new handlers", async () => {
  for (const type of ["invoice.paid", "customer.subscription.updated"]) {
    const h = harness(type, { ready: false });
    assert.equal((await h.run()).status, 200);
    assert.deepEqual(h.calls, []);
  }
});
test("invalid signatures never grant credits or recover schedules", async () => {
  const h = harness("invoice.paid", { signatureValid: false });
  assert.equal((await h.run()).status, 500);
  assert.deepEqual(h.calls, []);
});
