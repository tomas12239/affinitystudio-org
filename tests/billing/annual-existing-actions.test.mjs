import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import vm from "node:vm";
import { readFileSync } from "node:fs";

function harness(state = "scheduled", annual = false, user = "u") {
  const calls = [];
  const change = {
    id: "change1",
    user_uuid: "u",
    subscription_id: "sub_1",
    state,
    to_plan: { price_id: "price_year" },
  };
  const stripe = {
    subscriptions: {
      retrieve: async () => ({
        items: {
          data: [{ price: { id: annual ? "price_year" : "price_month" } }],
        },
        schedule: "sched_1",
      }),
    },
    subscriptionSchedules: {
      retrieve: async () => ({
        id: "sched_1",
        metadata: { annual_change_id: "change1" },
      }),
      release: async () => calls.push("release-active"),
    },
  };
  const output = ts.transpileModule(
    readFileSync(
      new URL(
        "../../services/billing/annual-existing-actions.ts",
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
  const exports = {};
  vm.runInNewContext(output, {
    exports,
    Response,
    URL,
    console,
    require: (n) => {
      if (n === "@/services/user") return { getUserUuid: async () => user };
      if (n === "./annual-change")
        return {
          annualStorageReady: () => true,
          billingStripe: () => stripe,
          releaseAnnual: async () => calls.push("release-monthly"),
        };
      if (n === "./annual-store")
        return {
          latestChange: async () => change,
          withBillingLock: async (k, fn) => fn(),
        };
      if (n === "@/models/db") return {};
      if (n === "@/lib/billing/annual-policy")
        return { stripeId: (x) => (typeof x === "string" ? x : x.id) };
      throw new Error(n);
    },
  });
  const run = (
    action,
    body = { subscriptionId: "sub_1", reason: "too_expensive" },
  ) =>
    exports.withAnnualAwareAction(
      new Request("https://phototea.test/api/subscription/cancel", {
        method: "POST",
        headers: {
          origin: "https://phototea.test",
          "content-type": "application/json",
        },
        body: body === "__broken_json__" ? "{" : JSON.stringify(body),
      }),
      action,
      async () => {
        calls.push("existing-handler");
        return Response.json({ ok: true });
      },
    );
  return { calls, run };
}
test("cancel renewal first releases monthly-to-annual reservation", async () => {
  const h = harness();
  assert.equal((await h.run("cancel")).status, 200);
  assert.deepEqual(h.calls, ["release-monthly", "existing-handler"]);
});
test("cancel after annual phase starts preserves annual price, even before paid webhook", async () => {
  const h = harness("scheduled", true);
  assert.equal((await h.run("cancel")).status, 200);
  assert.deepEqual(h.calls, ["release-active", "existing-handler"]);
});
test("retention cannot overwrite a pending annual schedule", async () => {
  const h = harness();
  assert.equal((await h.run("retain")).status, 409);
  assert.deepEqual(h.calls, []);
});
test("another user cannot release owned schedule", async () => {
  const h = harness("scheduled", false, "other");
  assert.equal((await h.run("cancel")).status, 404);
  assert.deepEqual(h.calls, []);
});
test("invalid cancellation reason produces no billing mutations", async () => {
  const h = harness();
  assert.equal(
    (await h.run("cancel", { subscriptionId: "sub_1", reason: "invalid" }))
      .status,
    400,
  );
  assert.deepEqual(h.calls, []);
});
test("review state does not automatically modify billing", async () => {
  const h = harness("review");
  assert.equal((await h.run("cancel")).status, 409);
  assert.deepEqual(h.calls, []);
});

test("malformed cancellation and retention payloads return 400 without billing mutations", async () => {
  for (const action of ["cancel", "retain"]) {
    for (const body of [null, [], "__broken_json__"]) {
      const h = harness();
      assert.equal((await h.run(action, body)).status, 400);
      assert.deepEqual(h.calls, []);
    }
  }
});
