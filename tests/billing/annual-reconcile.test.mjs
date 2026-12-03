import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import * as policy from "../../lib/billing/annual-policy.ts";
function harness(freshState, edit = false, invoiceFailure = false) {
  const scanned = {
    id: "c1",
    subscription_id: "sub_1",
    schedule_id: "sched_1",
    state: "scheduled",
    effective_at: 2000,
    created_at: new Date(1000000).toISOString(),
    from_plan: { price_id: "price_month" },
    to_plan: { price_id: "price_year" },
  };
  const fresh = { ...scanned, state: freshState };
  const patches = [];
  let scheduleReads = 0;
  const schedule = {
    status: "active",
    metadata: { annual_change_id: "c1" },
    end_behavior: edit ? "cancel" : "release",
    phases: [
      {
        end_date: 2000,
        proration_behavior: "none",
        items: [{ price: "price_month", quantity: 1 }],
      },
      {
        start_date: 2000,
        proration_behavior: "none",
        items: [{ price: "price_year", quantity: 1 }],
      },
    ],
  };
  const query = {
    select: () => query,
    neq: () => query,
    order: () => query,
    limit: async () => ({ data: [scanned] }),
  };
  const exports = {};
  vm.runInNewContext(
    ts.transpileModule(
      readFileSync(
        new URL("../../services/billing/annual-reconcile.ts", import.meta.url),
        "utf8",
      ),
      {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      },
    ).outputText,
    {
      exports,
      Date,
      console,
      require: (n) => {
        if (n === "@/models/db") return { getTableName: (s) => s };
        if (n === "./annual-store")
          return {
            latestChange: async () =>
              freshState === "unmanaged" ? null : scanned,
            getChange: async () => ({ ...fresh }),
            saveChange: async (id, p) => {
              patches.push(p);
              Object.assign(fresh, p);
            },
            withBillingLock: async (key, fn) => fn(),
          };
        if (n === "./annual-change")
          return {
            billingStripe: () => ({
              subscriptionSchedules: {
                retrieve: async () => {
                  scheduleReads++;
                  return schedule;
                },
              },
              subscriptions: {
                retrieve: async () => ({
                  items: { data: [{ price: { id: "price_month" } }] },
                }),
              },
              invoices: {
                list: () => ({
                  async *[Symbol.asyncIterator]() {
                    if (invoiceFailure) throw new Error("invoice unavailable");
                  },
                }),
              },
            }),
            configureAnnual: async () => {},
            releaseAnnual: async () => {},
          };
        if (n === "./annual-invoice")
          return { fulfillAnnualInvoice: async () => {} };
        if (n === "@/lib/billing/annual-policy") return policy;
        throw new Error(n);
      },
    },
  );
  return {
    run: () => exports.reconcileAnnualSubscription("sub_1"),
    patches,
    reads: () => scheduleReads,
  };
}
test("reconcile rereads cancellation after acquiring the lock", async () => {
  const h = harness("cancelled");
  await h.run();
  assert.equal(h.reads(), 0);
  assert.ok(h.patches.every((p) => !p.state));
});
test("reconcile does not overwrite paid state from stale scan", async () => {
  const h = harness("applied");
  await h.run();
  assert.equal(h.reads(), 0);
  assert.ok(h.patches.every((p) => !p.state));
});
test("schedule edited to cancel at end is flagged for review", async () => {
  const h = harness("scheduled", true);
  await h.run();
  assert.ok(h.patches.some((p) => p.state === "review"));
});
test("unchanged annual schedule remains scheduled", async () => {
  const h = harness("scheduled");
  await h.run();
  assert.ok(h.patches.every((p) => !p.state));
});

test("unmanaged subscriptions are ignored by recovery", async () => {
  const h = harness("unmanaged");
  await h.run();
  assert.equal(h.reads(), 0);
  assert.equal(h.patches.length, 0);
});
test("recovery failures propagate so the webhook can return non-2xx for retry", async () => {
  const h = harness("applied", false, true);
  await assert.rejects(h.run(), /invoice unavailable/);
});
