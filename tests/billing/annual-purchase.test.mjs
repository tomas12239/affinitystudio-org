import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { webcrypto } from "node:crypto";
import * as policy from "../../lib/billing/annual-policy.ts";
import { getPaymentProduct } from "../../lib/payment/catalog.ts";
const src = ts.transpileModule(
  readFileSync(
    new URL("../../services/billing/annual-purchase.ts", import.meta.url),
    "utf8",
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  },
).outputText;
function harness() {
  const order = {
    order_no: "o1",
    user_uuid: "u",
    product_id: "starter_yearly",
    interval: "year",
    amount: 28680,
    credits: 13200,
    currency: "usd",
    status: "created",
  };
  const session = {
    id: "cs_1",
    customer: "cus_1",
    subscription: "sub_1",
    invoice: "in_1",
    amount_total: 28680,
    payment_status: "paid",
    metadata: {
      order_no: "o1",
      user_uuid: "u",
      billing_policy: "immediate_annual_v1",
    },
  };
  const invoice = {
    id: "in_1",
    customer: "cus_1",
    subscription: "sub_1",
    billing_reason: "subscription_create",
    status: "paid",
    amount_paid: 28680,
  };
  const sub = {
    id: "sub_1",
    customer: "cus_1",
    items: {
      data: [
        {
          quantity: 1,
          price: {
            id: "price_year",
            unit_amount: 28680,
            currency: "usd",
            recurring: { interval: "year", interval_count: 1 },
          },
        },
      ],
    },
  };
  const changes = [];
  let grants = 0,
    links = 0;
  const stripe = {
    checkout: { sessions: { retrieve: async () => session } },
    subscriptions: { retrieve: async () => sub },
    invoices: { retrieve: async () => invoice },
  };
  const db = {
    from() {
      const q = {
        update() {
          links++;
          return q;
        },
        eq() {
          return q;
        },
        then(resolve) {
          return Promise.resolve({ error: null }).then(resolve);
        },
        async insert(c) {
          if (changes.length) return { error: { code: "23505" } };
          changes.push(c);
          return { error: null };
        },
      };
      return q;
    },
  };
  const exports = {};
  vm.runInNewContext(src, {
    exports,
    Date,
    crypto: webcrypto,
    require(name) {
      if (name === "@/models/db") return { getTableName: (x) => x };
      if (name === "@/lib/payment/catalog") return { getPaymentProduct };
      if (name === "@/lib/billing/annual-policy") return policy;
      if (name === "./annual-store") return { billingDb: () => db };
      if (name === "./annual-change") return { billingStripe: () => stripe };
      if (name === "./annual-invoice")
        return {
          fulfillAnnualInvoice: async () => {
            grants++;
          },
        };
      throw Error(name);
    },
  });
  return {
    order,
    session,
    sub,
    invoice,
    changes,
    run: () => exports.fulfillAnnualPurchase({ id: "cs_1" }, order, "evt1"),
    counts: () => ({ grants, links }),
  };
}
test("annual purchase verifies provider data and enrolls renewals using actual price", async () => {
  const h = harness();
  await h.run();
  assert.equal(h.changes[0].mode, "purchase");
  assert.equal(h.changes[0].invoice_id, "in_1");
  assert.equal(h.changes[0].to_plan.price_id, "price_year");
  assert.equal(h.counts().grants, 1);
  await h.run();
  assert.equal(h.changes.length, 1);
});
test("unpaid, wrong owner, customer, amount or local plan cannot grant credits", async () => {
  for (const mutate of [
    (h) => (h.session.payment_status = "unpaid"),
    (h) => (h.session.metadata.user_uuid = "other"),
    (h) => (h.sub.customer = "other"),
    (h) => (h.invoice.amount_paid = 1),
    (h) => (h.order.credits = 999999),
    (h) => (h.sub.items.data[0].price.unit_amount = 1),
  ]) {
    const h = harness();
    mutate(h);
    await assert.rejects(() => h.run());
    assert.equal(h.counts().grants, 0);
    assert.equal(h.counts().links, 0);
  }
});
