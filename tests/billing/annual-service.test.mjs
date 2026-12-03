import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import * as policy from "../../lib/billing/annual-policy.ts";

function harness({ lostCreate = false, expired = false } = {}) {
  const end = Math.floor(Date.now() / 1000) + (expired ? -1 : 10000);
  const from = {
    product_id: "starter_monthly",
    product_name: "Starter Monthly",
    amount: 2990,
    currency: "usd",
    credits: 1100,
    interval: "month",
    valid_months: 1,
    price_id: "price_month",
  };
  const to = {
    ...from,
    product_id: "starter_yearly",
    amount: 28680,
    credits: 13200,
    interval: "year",
    valid_months: 12,
    price_id: "price_year",
  };
  const sub = {
    id: "sub_1",
    customer: "cus_1",
    status: "active",
    collection_method: "charge_automatically",
    currency: "usd",
    discounts: [],
    current_period_start: end - 10000,
    current_period_end: end,
    items: {
      data: [
        {
          id: "si_1",
          quantity: 1,
          price: {
            id: "price_month",
            billing_scheme: "per_unit",
            unit_amount: 2990,
            recurring: {
              usage_type: "licensed",
              interval: "month",
              interval_count: 1,
            },
          },
        },
      ],
    },
  };
  const c = {
    id: "00000000-0000-4000-8000-000000000001",
    user_uuid: "u",
    subscription_id: "sub_1",
    anchor_order_no: "first",
    from_plan: from,
    to_plan: to,
    effective_at: end,
    expires_at: new Date(Date.now() + 600000).toISOString(),
    fingerprint: policy.subscriptionFingerprint(sub),
    state: "submitting",
    schedule_id: null,
  };
  let schedule = null,
    lose = lostCreate;
  const calls = [];
  const stripe = {
    subscriptions: { retrieve: async () => sub },
    customers: { retrieve: async () => ({ id: "cus_1", balance: 0 }) },
    invoices: { list: async () => ({ data: [] }) },
    invoiceItems: { list: async () => ({ data: [] }) },
    subscriptionSchedules: {
      create: async (params, opts) => {
        calls.push(["create", params, opts]);
        assert.deepEqual(Object.keys(params), ["from_subscription"]);
        if (!schedule) {
          schedule = {
            id: "sched_1",
            subscription: sub.id,
            metadata: {},
            status: "active",
            end_behavior: "release",
            phases: [
              {
                start_date: sub.current_period_start,
                end_date: end,
                items: [{ price: "price_month", quantity: 1 }],
                metadata: {},
              },
            ],
          };
          sub.schedule = schedule.id;
        }
        if (lose) {
          lose = false;
          throw new Error("network timeout after create");
        }
        return structuredClone(schedule);
      },
      retrieve: async () => structuredClone(schedule),
      update: async (id, p, opts) => {
        calls.push(["update", id, p, opts]);
        schedule = { ...schedule, ...p };
        return structuredClone(schedule);
      },
      release: async (id, p, opts) => {
        calls.push(["release", id, p, opts]);
        schedule.status = "released";
        schedule.released_subscription = sub.id;
        schedule.subscription = null;
        sub.schedule = null;
        return structuredClone(schedule);
      },
    },
  };
  let recoveries = 0;
  const store = {
    billingDb: () => {
      const filters = {};
      const query = {
        select: () => query,
        eq: (k,v) => { filters[k]=v; return query; },
        order: () => query,
        limit: () => query,
        maybeSingle: async () => ({data: filters.user_uuid === c.user_uuid && filters.sub_id === c.subscription_id ? {order_no: c.anchor_order_no} : null}),
      };
      return {from: () => query};
    },
    saveChange: async (id, patch) => Object.assign(c, patch),
    getChange: async () => structuredClone(c),
    latestChange: async () => structuredClone(c),
    withBillingLock: async (key, fn) => fn(),
  };
  const src = readFileSync(
    new URL("../../services/billing/annual-change.ts", import.meta.url),
    "utf8",
  );
  const output = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const exports = {};
  vm.runInNewContext(output, {
    exports,
    require: (name) => {
      if (name === "./annual-price") return {};
      if (name === "./annual-reconcile") return {reconcileAnnualSubscription: async () => { recoveries++; c.state="scheduled"; }};
      if (name === "stripe")
        return class {
          static createFetchHttpClient() {
            return {};
          }
          constructor() {
            return stripe;
          }
        };
      if (name === "@/lib/billing/annual-policy") return policy;
      if (name === "./annual-store") return store;
      if (name === "@/models/db") return { getTableName: (s) => s };
      if (name === "@/lib/payment/catalog") return {};
      throw new Error(name);
    },
    process: { env: { STRIPE_PRIVATE_KEY: "sk_test_fake" } },
    Date,
    console,
    crypto,
  });
  return { api: exports, c, sub, calls, getSchedule: () => schedule, recoveries: () => recoveries };
}
test("schedule has no immediate charge and retains original subscription", async () => {
  const h = harness();
  await h.api.configureAnnual(h.c);
  assert.equal(h.c.state, "scheduled");
  assert.equal(h.c.schedule_id, "sched_1");
  const update = h.calls.find((c) => c[0] === "update")[2];
  assert.equal(update.proration_behavior, "none");
  assert.equal(update.end_behavior, "release");
  assert.equal(update.phases[0].items[0].price, "price_month");
  assert.equal(update.phases[1].items[0].price, "price_year");
  assert.equal(update.phases[0].end_date, update.phases[1].start_date);
  assert.equal(update.phases[1].iterations, 1);
  assert.equal(h.sub.id, "sub_1");
});
test("lost Stripe create response recovers same schedule and stable idempotency key", async () => {
  const h = harness({ lostCreate: true });
  await assert.rejects(() => h.api.configureAnnual(h.c));
  assert.equal(h.c.schedule_id, null);
  await h.api.configureAnnual(h.c);
  const creates = h.calls.filter((c) => c[0] === "create");
  assert.equal(creates.length, 2);
  assert.equal(creates[0][2].idempotencyKey, creates[1][2].idempotencyKey);
  assert.equal(h.c.schedule_id, "sched_1");
  assert.equal(h.c.state, "scheduled");
});
test("retry after success does not recreate or rewrite phases", async () => {
  const h = harness();
  await h.api.configureAnnual(h.c);
  await h.api.configureAnnual(h.c);
  assert.equal(h.calls.filter((c) => c[0] === "create").length, 1);
  assert.equal(h.calls.filter((c) => c[0] === "update").length, 1);
});
test("cancel releases schedule, preserving original monthly subscription", async () => {
  const h = harness();
  await h.api.configureAnnual(h.c);
  await h.api.releaseAnnual(h.c);
  await h.api.releaseAnnual(h.c);
  assert.equal(h.c.state, "cancelled");
  assert.equal(h.sub.items.data[0].price.id, "price_month");
  assert.equal(h.sub.schedule, null);
  assert.equal(h.calls.filter((c) => c[0] === "release").length, 1);
});
test("expired period is sent to review without touching Stripe", async () => {
  const h = harness({ expired: true });
  await h.api.configureAnnual(h.c);
  assert.equal(h.c.state, "review");
  assert.equal(h.calls.length, 0);
});
test("cannot silently claim foreign schedule", async () => {
  const h = harness();
  await h.api.configureAnnual(h.c);
  h.getSchedule().metadata.annual_change_id = "foreign";
  await assert.rejects(() => h.api.configureAnnual(h.c));
  await assert.rejects(() => h.api.releaseAnnual(h.c));
});

test("released schedule recovers a lost local save even after the original switch date", async () => {
  const h = harness();
  await h.api.configureAnnual(h.c);
  await h.api.releaseAnnual(h.c);
  h.c.state = "cancel_requested";
  h.c.effective_at = Math.floor(Date.now() / 1000) - 10;
  await h.api.releaseAnnual(h.c);
  assert.equal(h.c.state, "cancelled");
  assert.equal(h.calls.filter((c) => c[0] === "release").length, 1);
});
test("an already released reservation cannot be reported as scheduled by recovery", async () => {
  const h = harness();
  await h.api.configureAnnual(h.c);
  await h.api.releaseAnnual(h.c);
  h.c.state = "submitting";
  await h.api.configureAnnual(h.c);
  assert.equal(h.c.state, "review");
});

test("Billing refresh recovers only after ownership validation and returns fresh state", async () => {
  const h = harness();
  const state = await h.api.getAnnualState("u", "sub_1");
  assert.equal(h.recoveries(), 1);
  assert.equal(state.change.state, "scheduled");
});
test("another user cannot trigger recovery through Billing refresh", async () => {
  const h = harness();
  await assert.rejects(h.api.getAnnualState("other", "sub_1"), /NOT_FOUND/);
  assert.equal(h.recoveries(), 0);
});
